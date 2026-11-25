const create = jest.fn();

jest.mock('@anthropic-ai/sdk', () => {
  class APIError extends Error {
    status = 500;
  }
  class RateLimitError extends APIError {}
  const Anthropic = jest.fn().mockImplementation(() => ({ beta: { messages: { create } } }));
  Object.assign(Anthropic, { APIError, RateLimitError });
  return { __esModule: true, default: Anthropic };
});

import { DishAssistantService } from './dish-assistant.service';

const question = {
  businessName: 'Brew & Bean',
  currencyCode: 'INR',
  popular: ['Cappuccino'],
  dishName: 'Walnut brownie',
  question: 'Is it gluten free?',
  menu: [
    {
      name: 'Walnut brownie',
      category: 'Desserts',
      description: 'Contains nuts, gluten and dairy.',
      priceMinor: 15_000,
      isVeg: true,
      isAvailable: true,
      isRecommended: false,
    },
  ],
};

const configWith = (apiKey?: string) =>
  ({ dishAssistant: apiKey ? { apiKey, model: 'claude-opus-5-5' } : null }) as never;

describe('DishAssistantService', () => {
  beforeEach(() => create.mockReset());

  it('is off without an API key and never calls the API', async () => {
    const assistant = new DishAssistantService(configWith());
    expect(assistant.enabled).toBe(false);
    await expect(assistant.answer(question)).resolves.toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('asks about the dish with the menu as cached context and returns the text', async () => {
    create.mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        { type: 'thinking', thinking: '' },
        { type: 'text', text: 'No — the brownie contains gluten. The cheesecake may suit you; please check with staff.' },
      ],
    });
    const assistant = new DishAssistantService(configWith('test-key'));

    await expect(assistant.answer(question)).resolves.toMatch(/^No — the brownie contains gluten/);
    const params = create.mock.calls[0][0];
    expect(params).toMatchObject({
      model: 'claude-opus-5-5',
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low' },
      messages: [{ role: 'user', content: 'About "Walnut brownie": Is it gluten free?' }],
    });
    expect(params.system[1].cache_control).toEqual({ type: 'ephemeral' });
    expect(params.system[1].text).toContain('Walnut brownie (₹150.00)');
  });

  it('hands the question to staff when the model declines or the call fails', async () => {
    const assistant = new DishAssistantService(configWith('test-key'));
    create.mockResolvedValueOnce({ stop_reason: 'refusal', content: [] });
    await expect(assistant.answer(question)).resolves.toBeNull();
    create.mockRejectedValueOnce(new Error('socket hang up'));
    await expect(assistant.answer(question)).resolves.toBeNull();
  });
});
