import mongoose from 'mongoose';

const changeItemSchema = new mongoose.Schema({
  path: { type: String, required: true },
  operation: {
    type: String,
    enum: ['added', 'modified', 'deleted', 'renamed'],
    required: true,
  },
  oldContent: { type: String, default: '' },
  newContent: { type: String, default: '' },
  originalHash: { type: String, default: null },
  diff: { type: String, default: '' },
  language: { type: String, default: 'javascript' },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'applying', 'applied', 'failed', 'stale'],
    default: 'pending',
  },
  additions: { type: Number, default: 0 },
  deletions: { type: Number, default: 0 },
  explanation: {
    whatChanged: { type: String, default: '' },
    why: { type: String, default: '' },
  },
  appliedAt: { type: Date },
  rejectedAt: { type: Date },
  error: { type: String },
});

const changeSetSchema = new mongoose.Schema({
  projectId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Project',
    required: true,
  },
  repositoryId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Repository',
  },
  executionId: {
    type: String,
    required: true,
    index: true,
  },
  summary: { type: String, default: '' },
  reasoning: { type: String, default: '' },
  confidence: { type: Number, default: 1 },
  totalAdditions: { type: Number, default: 0 },
  totalDeletions: { type: Number, default: 0 },
  status: {
    type: String,
    enum: ['pending', 'partially_approved', 'approved', 'rejected', 'applied', 'failed', 'stale'],
    default: 'pending',
  },
  changes: [changeItemSchema],
  reviewerFeedback: {
    verdict: { type: String },
    summary: { type: String },
    issuesCount: { type: Number, default: 0 },
  },
}, { timestamps: true });

const Change = mongoose.model('Change', changeSetSchema);
export default Change;
