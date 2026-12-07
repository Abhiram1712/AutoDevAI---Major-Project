import mongoose from 'mongoose';

const agentExecutionSchema = new mongoose.Schema({
  executionId: { type: String, required: true, index: true },
  agentName: { type: String, required: true },
  status: { type: String, enum: ['completed', 'failed'], required: true },
  step: { type: String },
  revisionCount: { type: Number, default: 0 },
  error: { type: String, default: null },
  durationMs: { type: Number, default: null },
}, { timestamps: true });

agentExecutionSchema.index({ executionId: 1, createdAt: -1 });
export default mongoose.model('AgentExecution', agentExecutionSchema);
