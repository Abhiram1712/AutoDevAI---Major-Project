import mongoose from 'mongoose';

const executionEventSchema = new mongoose.Schema({
  type: { type: String, required: true },
  nodeName: { type: String },
  step: { type: String },
  level: { type: String },
  message: { type: String },
  metadata: { type: mongoose.Schema.Types.Mixed },
  timestamp: { type: Date, default: Date.now },
}, { _id: false });

const executionSchema = new mongoose.Schema({
  executionId: { type: String, required: true, unique: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
  repositoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Repository', default: null },
  prompt: { type: String, required: true, maxlength: 20000 },
  status: { type: String, enum: ['queued', 'running', 'completed', 'failed', 'cancelled', 'needs_approval'], default: 'queued', index: true },
  currentAgent: { type: String, default: null },
  currentStep: { type: String, default: 'Starting' },
  revisionCount: { type: Number, default: 0 },
  summary: { type: String, default: '' },
  error: { type: String, default: null },
  startedAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
  durationMs: { type: Number, default: null },
  events: { type: [executionEventSchema], default: [] },
}, { timestamps: true });

executionSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.model('Execution', executionSchema);
