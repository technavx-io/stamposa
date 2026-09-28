import type { Lead } from '@prisma/client';
import { AppConfigService } from '../config/app-config.service';
import { EmailProvider } from '../email/email.types';
import { PrismaService } from '../prisma/prisma.service';
import { LeadsService } from './leads.service';

function makeLead(overrides: Partial<Lead> = {}): Lead {
  const now = new Date();
  return {
    id: 'lead_1',
    email: 'darshan@example.com',
    name: null,
    source: 'website',
    tags: [],
    unsubscribeToken: 'token_' + 'a'.repeat(58),
    subscribedAt: now,
    unsubscribedAt: null,
    unsubscribeReason: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  } as Lead;
}

function makeService(overrides: {
  findUnique?: jest.Mock;
  create?: jest.Mock;
  update?: jest.Mock;
  findMany?: jest.Mock;
  count?: jest.Mock;
  transaction?: jest.Mock;
} = {}) {
  const findUnique = overrides.findUnique ?? jest.fn().mockResolvedValue(null);
  const create = overrides.create ?? jest.fn().mockImplementation(({ data }) => makeLead(data));
  const update = overrides.update ?? jest.fn().mockImplementation(({ data, where }) => makeLead({ id: where.id, ...data }));
  const findMany = overrides.findMany ?? jest.fn().mockResolvedValue([]);
  const count = overrides.count ?? jest.fn().mockResolvedValue(0);
  const $transaction = overrides.transaction ?? jest.fn().mockImplementation(async (ops) => {
    // We don't actually run the operations — just return zeros/empties.
    return Promise.all(ops.map(() => Promise.resolve(0)));
  });

  const prisma = {
    lead: { findUnique, create, update, findMany, count },
    $transaction,
  } as unknown as PrismaService;

  const config = { apiPublicUrl: 'https://api.stamposa.com' } as AppConfigService;

  const sent: Array<{ to: string; subject: string; text: string; html?: string }> = [];
  const email: EmailProvider = {
    sendEmail: jest.fn().mockImplementation(async (msg) => {
      sent.push(msg);
    }),
  };

  return {
    service: new LeadsService(prisma, config, email),
    prisma,
    findUnique,
    create,
    update,
    findMany,
    count,
    email,
    sent,
  };
}

describe('LeadsService.subscribe', () => {
  it('creates a new lead with a hex unsubscribe token', async () => {
    const { service, create, findUnique } = makeService();
    const lead = await service.subscribe({ email: 'Foo@Example.COM', tags: ['ref:dubai'] });
    expect(findUnique).toHaveBeenCalledWith({ where: { email: 'foo@example.com' } });
    expect(create).toHaveBeenCalledTimes(1);
    const arg = create.mock.calls[0][0];
    expect(arg.data.email).toBe('foo@example.com');
    expect(arg.data.tags).toEqual(['ref:dubai']);
    expect(arg.data.unsubscribeToken).toMatch(/^[0-9a-f]{64}$/);
    expect(lead.email).toBe('foo@example.com');
  });

  it('is idempotent for an active subscriber (no token rotation, tags merge)', async () => {
    const existing = makeLead({ tags: ['ref:goa'] });
    const { service, findUnique, update } = makeService({
      findUnique: jest.fn().mockResolvedValue(existing),
    });
    await service.subscribe({ email: existing.email, tags: ['ref:dubai'] });
    expect(findUnique).toHaveBeenCalled();
    expect(update).toHaveBeenCalledTimes(1);
    const arg = update.mock.calls[0][0];
    // Token stays the same for an already-subscribed row.
    expect(arg.data.unsubscribeToken).toBeUndefined();
    expect(arg.data.unsubscribedAt).toBeUndefined();
    expect(arg.data.tags.sort()).toEqual(['ref:dubai', 'ref:goa']);
  });

  it('resubscribing clears unsubscribedAt and rotates the token', async () => {
    const existing = makeLead({
      unsubscribedAt: new Date(),
      unsubscribeReason: 'too many',
      unsubscribeToken: 'old' + 'x'.repeat(61),
    });
    const { service, update } = makeService({
      findUnique: jest.fn().mockResolvedValue(existing),
    });
    await service.subscribe({ email: existing.email });
    const arg = update.mock.calls[0][0];
    expect(arg.data.unsubscribedAt).toBeNull();
    expect(arg.data.unsubscribeReason).toBeNull();
    expect(arg.data.unsubscribeToken).toMatch(/^[0-9a-f]{64}$/);
    expect(arg.data.unsubscribeToken).not.toBe(existing.unsubscribeToken);
  });
});

describe('LeadsService.unsubscribeByToken', () => {
  it('returns null for an unknown token (no leak)', async () => {
    const { service } = makeService({ findUnique: jest.fn().mockResolvedValue(null) });
    const res = await service.unsubscribeByToken('bogus');
    expect(res).toBeNull();
  });

  it('unsubscribes a currently-subscribed lead and stores the reason', async () => {
    const active = makeLead();
    const { service, update } = makeService({
      findUnique: jest.fn().mockResolvedValue(active),
    });
    await service.unsubscribeByToken(active.unsubscribeToken, 'too many emails');
    const arg = update.mock.calls[0][0];
    expect(arg.data.unsubscribedAt).toBeInstanceOf(Date);
    expect(arg.data.unsubscribeReason).toBe('too many emails');
  });

  it('is idempotent for an already-unsubscribed lead', async () => {
    const gone = makeLead({ unsubscribedAt: new Date('2026-01-01T00:00:00Z') });
    const { service, update } = makeService({
      findUnique: jest.fn().mockResolvedValue(gone),
    });
    const res = await service.unsubscribeByToken(gone.unsubscribeToken);
    expect(update).not.toHaveBeenCalled();
    expect(res?.id).toBe(gone.id);
  });
});

describe('LeadsService.broadcast', () => {
  it('sends one email per recipient with a per-lead unsubscribe URL', async () => {
    const recipients = [
      { id: 'l1', email: 'a@ex.com', unsubscribeToken: 't1' },
      { id: 'l2', email: 'b@ex.com', unsubscribeToken: 't2' },
    ];
    const { service, email, sent } = makeService({
      findMany: jest.fn().mockResolvedValue(recipients),
    });

    const res = await service.broadcast({
      subject: 'Hello',
      textBody: 'First line\n\nSecond line',
    });

    expect(res).toEqual({ total: 2, sent: 2, failed: 0 });
    expect(email.sendEmail).toHaveBeenCalledTimes(2);
    expect(sent[0].to).toBe('a@ex.com');
    expect(sent[0].html).toContain('https://api.stamposa.com/v1/public/leads/unsubscribe/t1');
    expect(sent[1].html).toContain('https://api.stamposa.com/v1/public/leads/unsubscribe/t2');
    // Auto-converted plain-text produces paragraph tags.
    expect(sent[0].html).toContain('<p ');
  });

  it('counts failures without aborting the fan-out', async () => {
    const recipients = [
      { id: 'l1', email: 'ok@ex.com', unsubscribeToken: 't1' },
      { id: 'l2', email: 'bad@ex.com', unsubscribeToken: 't2' },
      { id: 'l3', email: 'ok2@ex.com', unsubscribeToken: 't3' },
    ];
    const email: EmailProvider = {
      sendEmail: jest
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error('bounce'))
        .mockResolvedValueOnce(undefined),
    };
    const prisma = {
      lead: {
        findMany: jest.fn().mockResolvedValue(recipients),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
      },
      $transaction: jest.fn(),
    } as unknown as PrismaService;
    const config = { apiPublicUrl: 'https://api.stamposa.com' } as AppConfigService;
    const service = new LeadsService(prisma, config, email);

    const res = await service.broadcast({ subject: 'S', textBody: 'B' });
    expect(res).toEqual({ total: 3, sent: 2, failed: 1 });
  });
});
