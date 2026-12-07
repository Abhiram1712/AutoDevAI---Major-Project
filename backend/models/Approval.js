import mongoose from 'mongoose';

const patchSchema = new mongoose.Schema({
  filePath: { type: String, required: true },
  originalSnippet: { type: String, required: true },
  replacementSnippet: { type: String, required: true },
  description: { type: String },
});

const newFileSchema = new mongoose.Schema({
  path: { type: String, required: true },
  description: { type: String },
  content: { type: String, required: true },
});

const approvalSchema = new mongoose.Schema({
  projectId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Project',
    required: true,
  },
  threadId: {
    type: String,
    required: true,
    description: 'The LangGraph thread ID associated with this approval.',
  },
  summary: {
    type: String,
    required: true,
  },
  riskLevel: {
    type: Number,
    required: true,
    description: 'Security risk score from 0 to 10.',
  },
  filesToModify: [{ path: String, description: String }],
  newFiles: [newFileSchema],
  patches: [patchSchema],
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'modified'],
    default: 'pending',
  },
  userFeedback: {
    type: String,
    description: 'Feedback provided by the user if the status is modified or rejected.',
  },
}, { timestamps: true });

export default mongoose.model('Approval', approvalSchema);
