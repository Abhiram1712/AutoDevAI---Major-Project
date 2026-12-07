import mongoose from 'mongoose';

const workflowThreadSchema = new mongoose.Schema(
  {
    threadId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    executionId: { type: String, index: true },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
      index: true,
    },
    repositoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Repository',
      default: null,
    },
    status: {
      type: String,
      enum: ['running', 'paused', 'completed', 'failed', 'cancelled'],
      default: 'running',
    },
    currentStep: {
      type: String,
      default: 'Starting',
    },
  },
  { timestamps: true }
);

workflowThreadSchema.index({ threadId: 1, userId: 1 });

const WorkflowThread = mongoose.model('WorkflowThread', workflowThreadSchema);
export default WorkflowThread;
