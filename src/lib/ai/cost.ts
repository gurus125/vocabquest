/** USD per million tokens (input, output). Used for spend tracking and budget alerts. */
const PRICES: Record<string, [number, number]> = {
  "claude-haiku-5-5": [0.1, 0.5],
  "claude-sonnet-5-5": [2, 10],
  "claude-opus-5-5": [4, 20],
  "claude-fable-5-2": [8, 40],
  "gpt-6-luna": [0.1, 0.5],
  "gpt-5.6-luna": [0.2, 1.2],
  mock: [0, 0],
};

export function costUsd(model: string, inputTokens: number, outputTokens: number): number {
  const [i, o] = PRICES[model] ?? PRICES["claude-opus-5-5"];
  return (inputTokens * i + outputTokens * o) / 1_000_000;
}
