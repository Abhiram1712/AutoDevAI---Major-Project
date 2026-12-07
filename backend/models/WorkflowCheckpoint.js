import mongoose from 'mongoose';

const workflowCheckpointSchema = new mongoose.Schema(
  {
    threadId: { type: String, required: true },
    checkpointNs: { type: String, default: '' },
    checkpointId: { type: String, required: true },
    parentCheckpointId: { type: String, default: null },
    checkpointType: { type: String, required: true, default: 'json' },
    checkpointData: { type: Buffer, required: true },
    metadataType: { type: String, required: true, default: 'json' },
    metadataData: { type: Buffer, required: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

workflowCheckpointSchema.index(
  { threadId: 1, checkpointNs: 1, checkpointId: 1 },
  { unique: true }
);
workflowCheckpointSchema.index({ threadId: 1, checkpointNs: 1, checkpointId: -1 });

const workflowWriteSchema = new mongoose.Schema(
  {
    threadId: { type: String, required: true },
    checkpointNs: { type: String, default: '' },
    checkpointId: { type: String, required: true },
    taskId: { type: String, required: true },
    idx: { type: Number, required: true },
    channel: { type: String, required: true },
    valueType: { type: String, required: true, default: 'json' },
    valueData: { type: Buffer, required: true },
  },
  { timestamps: true }
);

workflowWriteSchema.index(
  { threadId: 1, checkpointNs: 1, checkpointId: 1, taskId: 1, idx: 1 },
  { unique: true }
);

export const WorkflowCheckpoint = mongoose.model('WorkflowCheckpoint', workflowCheckpointSchema);
export const WorkflowWrite = mongoose.model('WorkflowWrite', workflowWriteSchema);
