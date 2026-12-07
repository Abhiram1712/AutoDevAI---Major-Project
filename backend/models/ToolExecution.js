import mongoose from 'mongoose';

const toolExecutionSchema = new mongoose.Schema({
  executionId: { type: String, required: true, index: true },
  toolName: { type: String, required: true },
  status: { type: String, enum: ['running', 'completed', 'failed'], required: true },
  attempt: { type: Number, default: 0 },
  durationMs: { type: Number, default: null },
  success: { type: Boolean, default: null },
  error: { type: String, default: null },
  argumentSummary: { type: mongoose.Schema.Types.Mixed, default: null },
}, { timestamps: true });

toolExecutionSchema.index({ executionId: 1, createdAt: -1 });
export default mongoose.model('ToolExecution', toolExecutionSchema);
