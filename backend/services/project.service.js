import Project from '../models/Project.js';
import { NotFoundError } from '../utils/errors.js';

export const createProject = async (userId, projectData) => {
  const project = await Project.create({
    ...projectData,
    user: userId,
  });
  return project;
};

export const getProjectsByUser = async (userId) => {
  const projects = await Project.find({ user: userId }).sort({ updatedAt: -1 });
  return projects;
};

export const getProjectById = async (projectId, userId) => {
  const project = await Project.findOne({ _id: projectId, user: userId });
  if (!project) {
    throw new NotFoundError('Project not found or unauthorized');
  }
  return project;
};

export const updateProject = async (projectId, userId, updateData) => {
  const project = await Project.findOneAndUpdate(
    { _id: projectId, user: userId },
    updateData,
    { new: true, runValidators: true }
  );

  if (!project) {
    throw new NotFoundError('Project not found or unauthorized');
  }

  return project;
};

export const deleteProject = async (projectId, userId) => {
  const project = await Project.findOneAndDelete({ _id: projectId, user: userId });

  if (!project) {
    throw new NotFoundError('Project not found or unauthorized');
  }

  return project;
};
