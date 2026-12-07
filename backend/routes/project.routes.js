import express from 'express';
import {
  createProject,
  getProjects,
  getProject,
  updateProject,
  deleteProject,
} from '../controllers/project.controller.js';
import { protect } from '../middlewares/auth.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  createProjectSchema,
  updateProjectSchema,
  projectIdParamsSchema,
} from '../validators/schemas.js';

const router = express.Router();

router.use(protect);

router.route('/')
  .post(validate(createProjectSchema), createProject)
  .get(getProjects);

router.route('/:id')
  .get(validate(projectIdParamsSchema), getProject)
  .put(validate(updateProjectSchema), updateProject)
  .delete(validate(projectIdParamsSchema), deleteProject);

export default router;
