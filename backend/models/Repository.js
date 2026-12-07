import mongoose from 'mongoose';

const repositorySchema = new mongoose.Schema(
  {
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
    },
    name: {
      type: String,
      required: [true, 'Repository name is required'],
      trim: true,
    },
    owner: {
      type: String,
      required: [true, 'Repository owner is required'],
      trim: true,
    },
    url: {
      type: String,
      required: [true, 'Repository URL is required'],
      trim: true,
    },
    branch: {
      type: String,
      default: 'main',
      trim: true,
    },
    localPath: {
      type: String,
      required: [true, 'Local path is required after cloning'],
    },
  },
  { timestamps: true }
);

const Repository = mongoose.model('Repository', repositorySchema);
export default Repository;
