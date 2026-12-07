import mongoose from 'mongoose';

const llmUsageSchema = new mongoose.Schema(
  {
    executionId: { type: String, required: true, index: true },
    agentName: { type: String, required: true },
    provider: { type: String, default: 'google-gemini' },
    model: { type: String, required: true },
    promptTokens: { type: Number, default: 0 },
    completionTokens: { type: Number, default: 0 },
    totalTokens: { type: Number, default: 0 },
    latencyMs: { type: Number, default: 0 },
    status: { type: String, enum: ['success', 'failed'], default: 'success' },
    retryCount: { type: Number, default: 0 },
    error: { type: String, default: null },
  },
  { timestamps: true }
);

const LLMUsage = mongoose.model('LLMUsage', llmUsageSchema);
export default LLMUsage;
