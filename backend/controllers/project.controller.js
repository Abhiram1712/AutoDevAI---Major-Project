import * as projectService from '../services/project.service.js';

export const createProject = async (req, res, next) => {
  try {
    const { name, githubUrl, description, status } = req.body;

    const project = await projectService.createProject(req.user._id, {
      name,
      githubUrl,
      description,
      status,
    });

    res.status(201).json(project);
  } catch (error) {
    next(error);
  }
};

export const getProjects = async (req, res, next) => {
  try {
    const projects = await projectService.getProjectsByUser(req.user._id);
    res.status(200).json(projects);
  } catch (error) {
    next(error);
  }
};

export const getProject = async (req, res, next) => {
  try {
    const project = await projectService.getProjectById(req.params.id, req.user._id);
    res.status(200).json(project);
  } catch (error) {
    next(error);
  }
};

export const updateProject = async (req, res, next) => {
  try {
    const { name, description, githubUrl, status } = req.body;
    const updateData = {};
    if (name) updateData.name = name;
    if (description !== undefined) updateData.description = description;
    if (githubUrl) updateData.githubUrl = githubUrl;
    if (status) updateData.status = status;

    const project = await projectService.updateProject(req.params.id, req.user._id, updateData);
    res.status(200).json(project);
  } catch (error) {
    next(error);
  }
};

export const deleteProject = async (req, res, next) => {
  try {
    await projectService.deleteProject(req.params.id, req.user._id);
    res.status(200).json({ message: 'Project deleted successfully' });
  } catch (error) {
    next(error);
  }
};
