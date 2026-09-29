import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { forbidden } from '../common/exceptions';
import { CurrentActor, Public, Roles } from './decorators/auth.decorators';
import { AuthActor } from './auth.types';
import { AuthService } from './auth.service';
import {
  ChangeEmailConfirmDto,
  ChangeEmailRequestDto,
  ChangePasswordDto,
  EmailLoginDto,
  ForgotPasswordDto,
  MerchantSignupDto,
  RefreshTokenDto,
  RegisterDto,
  RequestOtpDto,
  ResendEmailVerificationDto,
  ResetPasswordDto,
  UpdateMerchantNameDto,
  VerifyEmailDto,
  VerifyOtpDto,
} from './dto/auth-request.dto';
import {
  AuthResultDto,
  AuthSessionDto,
  EmailVerificationRequestedDto,
  MeDto,
  OtpRequestedDto,
  TokensDto,
} from './dto/auth-response.dto';

const OTP_THROTTLE = { default: { limit: 10, ttl: 60_000 } };
/**
 * Self-service password change is far more sensitive than an OTP request —
 * the current password is on the wire on every attempt, and each attempt is
 * an online brute-force try against argon2. Five attempts a minute is
 * generous for a real user re-typing their password and firmly slams the
 * door on any credential-stuffing.
 */
const CHANGE_PASSWORD_THROTTLE = { default: { limit: 5, ttl: 60_000 } };

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  // ── Merchant (email + password) ───────────────────────────────────────

  @Public()
  @Throttle(OTP_THROTTLE)
  @Post('merchant/signup')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a merchant account; emails a verification code' })
  @ApiOkResponse({ type: EmailVerificationRequestedDto })
  signupMerchant(@Body() dto: MerchantSignupDto): Promise<EmailVerificationRequestedDto> {
    return this.auth.signupMerchant(dto.email, dto.password, dto.name);
  }

  @Public()
  @Throttle(OTP_THROTTLE)
  @Post('merchant/verify-email')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm the emailed code and sign the new merchant in' })
  @ApiOkResponse({ type: AuthSessionDto })
  verifyMerchantEmail(@Body() dto: VerifyEmailDto): Promise<AuthSessionDto> {
    return this.auth.verifyMerchantEmail(dto.email, dto.code);
  }

  @Public()
  @Throttle(OTP_THROTTLE)
  @Post('merchant/verify-email/resend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Resend the merchant email verification code' })
  @ApiOkResponse({ type: OtpRequestedDto })
  resendMerchantVerification(@Body() dto: ResendEmailVerificationDto): Promise<OtpRequestedDto> {
    return this.auth.resendMerchantVerification(dto.email);
  }

  @Public()
  @Throttle(OTP_THROTTLE)
  @Post('merchant/login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Log a merchant in with email + password' })
  @ApiOkResponse({ type: AuthSessionDto })
  loginMerchant(@Body() dto: EmailLoginDto): Promise<AuthSessionDto> {
    return this.auth.loginMerchant(dto.email, dto.password);
  }

  // ── Merchant password reset (bug #3) ──────────────────────────────────

  @Public()
  @Throttle(OTP_THROTTLE)
  @Post('merchant/forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Email a password-reset link (silent for unknown emails)',
  })
  @ApiOkResponse({ type: OtpRequestedDto })
  requestPasswordReset(@Body() dto: ForgotPasswordDto): Promise<OtpRequestedDto> {
    return this.auth.requestPasswordReset(dto.email);
  }

  @Public()
  @Throttle(OTP_THROTTLE)
  @Post('merchant/reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Consume the reset link token, set a new password, and sign the merchant in',
  })
  @ApiOkResponse({ type: AuthSessionDto })
  resetPassword(@Body() dto: ResetPasswordDto): Promise<AuthSessionDto> {
    return this.auth.resetPassword(dto.token, dto.newPassword);
  }

  /**
   * Self-service password change for an authenticated merchant. Requires the
   * current password on every attempt (defence in depth: an attacker who has
   * a live access token still cannot rotate the password to lock the owner
   * out). Rate-limited per actor. On success returns 204 and revokes every
   * other refresh-token session for this merchant.
   */
  @Roles('MERCHANT')
  @Throttle(CHANGE_PASSWORD_THROTTLE)
  @Post('merchant/change-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change the merchant’s own password (requires current password)' })
  async changeMerchantPassword(
    @CurrentActor() actor: AuthActor,
    @Body() dto: ChangePasswordDto,
  ): Promise<void> {
    if (actor.role !== 'MERCHANT') return;
    await this.auth.changeMerchantPassword(actor.merchant.id, dto.currentPassword, dto.newPassword);
  }

  // ── Merchant profile (owner name + login email) ───────────────────────

  @Roles('MERCHANT')
  @Post('merchant/update-name')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update the merchant owner’s display name' })
  async updateMerchantName(
    @CurrentActor() actor: AuthActor,
    @Body() dto: UpdateMerchantNameDto,
  ): Promise<void> {
    if (actor.role !== 'MERCHANT') return;
    await this.auth.updateMerchantName(actor.merchant.id, dto.name);
  }

  /**
   * Login-email change is a two-step flow: request re-authenticates with the
   * current password and emails a 6-digit code to the NEW address; confirm
   * consumes that code and swaps the email in place. Same throttle as
   * change-password — the password is on the wire on every request attempt.
   */
  @Roles('MERCHANT')
  @Throttle(CHANGE_PASSWORD_THROTTLE)
  @Post('merchant/change-email/request')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Start a login-email change: verify password, email a code to the new address' })
  @ApiOkResponse({ type: OtpRequestedDto })
  requestMerchantEmailChange(
    @CurrentActor() actor: AuthActor,
    @Body() dto: ChangeEmailRequestDto,
  ): Promise<OtpRequestedDto> {
    if (actor.role !== 'MERCHANT') {
      // Belt-and-braces: the @Roles guard already refuses this.
      throw forbidden('MERCHANT_ONLY', 'Only merchants can change their login email.');
    }
    return this.auth.requestMerchantEmailChange(actor.merchant.id, dto.newEmail, dto.currentPassword);
  }

  @Roles('MERCHANT')
  @Throttle(CHANGE_PASSWORD_THROTTLE)
  @Post('merchant/change-email/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Confirm the code sent to the new address and update the login email' })
  confirmMerchantEmailChange(
    @CurrentActor() actor: AuthActor,
    @Body() dto: ChangeEmailConfirmDto,
  ): Promise<{ email: string }> {
    if (actor.role !== 'MERCHANT') {
      throw forbidden('MERCHANT_ONLY', 'Only merchants can change their login email.');
    }
    return this.auth.confirmMerchantEmailChange(actor.merchant.id, dto.newEmail, dto.code);
  }

  // ── Staff (email + password, created by the merchant) ─────────────────

  @Public()
  @Throttle(OTP_THROTTLE)
  @Post('staff/login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Log a staff member in with email + password' })
  @ApiOkResponse({ type: AuthSessionDto })
  loginStaff(@Body() dto: EmailLoginDto): Promise<AuthSessionDto> {
    return this.auth.loginStaff(dto.email, dto.password);
  }

  /**
   * Self-service password change for an authenticated staff member. Same
   * contract as the merchant version. Also exists as `POST /staff/password`
   * on the staff-console controller (legacy) — new frontends should call THIS
   * endpoint. Both call the same underlying service.
   */
  @Roles('STAFF')
  @Throttle(CHANGE_PASSWORD_THROTTLE)
  @Post('staff/change-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change the staff member’s own password (requires current password)' })
  async changeStaffPassword(
    @CurrentActor() actor: AuthActor,
    @Body() dto: ChangePasswordDto,
  ): Promise<void> {
    if (actor.role !== 'STAFF') return;
    await this.auth.changeStaffPassword(actor.staff.id, dto.currentPassword, dto.newPassword);
  }

  // ── Staff password reset (mirrors the merchant flow) ──────────────────

  @Public()
  @Throttle(OTP_THROTTLE)
  @Post('staff/forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Email a staff password-reset link (silent for unknown / inactive emails)',
  })
  @ApiOkResponse({ type: OtpRequestedDto })
  requestStaffPasswordReset(@Body() dto: ForgotPasswordDto): Promise<OtpRequestedDto> {
    return this.auth.requestStaffPasswordReset(dto.email);
  }

  @Public()
  @Throttle(OTP_THROTTLE)
  @Post('staff/reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Consume the staff reset token, set a new password, and sign the staff in',
  })
  @ApiOkResponse({ type: AuthSessionDto })
  resetStaffPassword(@Body() dto: ResetPasswordDto): Promise<AuthSessionDto> {
    return this.auth.resetStaffPassword(dto.token, dto.newPassword);
  }

  // ── Customer ──────────────────────────────────────────────────────────

  @Public()
  @Throttle(OTP_THROTTLE)
  @Post('customer/otp/request')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send a login/registration OTP to a customer phone or email' })
  @ApiOkResponse({ type: OtpRequestedDto })
  requestCustomerOtp(@Body() dto: RequestOtpDto): Promise<OtpRequestedDto> {
    return this.auth.requestOtp('CUSTOMER', dto.identifier);
  }

  @Public()
  @Throttle(OTP_THROTTLE)
  @Post('customer/otp/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify customer OTP — logs in, or returns a registration token for new phones' })
  @ApiOkResponse({ type: AuthResultDto })
  verifyCustomerOtp(@Body() dto: VerifyOtpDto): Promise<AuthResultDto> {
    return this.auth.verifyOtp('CUSTOMER', dto.identifier, dto.code);
  }

  @Public()
  @Post('customer/register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Complete customer registration after OTP verification' })
  @ApiOkResponse({ type: AuthSessionDto })
  registerCustomer(@Body() dto: RegisterDto): Promise<AuthSessionDto> {
    return this.auth.registerCustomer(dto.registrationToken, dto.name);
  }

  // ── Session ───────────────────────────────────────────────────────────

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate a refresh token into a new token pair' })
  @ApiOkResponse({ type: TokensDto })
  refresh(@Body() dto: RefreshTokenDto): Promise<TokensDto> {
    return this.auth.refresh(dto.refreshToken);
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke a refresh token (idempotent)' })
  async logout(@Body() dto: RefreshTokenDto): Promise<{ success: true }> {
    await this.auth.logout(dto.refreshToken);
    return { success: true };
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Current actor profile (any role)' })
  @ApiOkResponse({ type: MeDto })
  me(@CurrentActor() actor: AuthActor): MeDto {
    return this.auth.me(actor);
  }
}
