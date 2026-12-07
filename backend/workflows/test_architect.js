import { architectNode } from './nodes/architect.js';
import dotenv from 'dotenv';
dotenv.config({ path: '../.env' });

const testArchitect = async () => {
  if (!process.env.OPENAI_API_KEY) {
    console.warn('\n⚠️ OPENAI_API_KEY is not set. Please set it to test the architect.');
    return;
  }

  // Mock state with a filled plan and repository analysis
  const mockState = {
    projectId: 'test_project_id',
    plan: {
      overview: 'Add a user authentication system with JWT, including signup, login, and protected routes.',
      subtasks: [
        'Create User model with fields: email, passwordHash, createdAt',
        'Create signup and login REST endpoints',
        'Implement JWT middleware for route protection',
        'Create a frontend login page component',
      ],
    },
    repositoryAnalysis: {
      framework: 'Express + React',
      language: 'JavaScript',
      architecture: 'Clean Architecture (Controller → Service → Model)',
      dependencies: ['express', 'mongoose', 'jsonwebtoken', 'react', 'tailwindcss'],
      entryPoints: ['backend/server.js', 'frontend/src/main.jsx'],
    },
  };

  console.log('Invoking Architect Node...\n');
  const result = await architectNode(mockState);

  if (result.architecture) {
    console.log('\n--- Folder Structure ---');
    console.log(result.architecture.folderStructure);
    console.log('\n--- API Design ---');
    console.log(result.architecture.apiDesign);
    console.log('\n--- Database Schema ---');
    console.log(result.architecture.databaseSchema);
    console.log('\n--- Class Diagram ---');
    console.log(result.architecture.classDiagram);
    console.log('\n--- Sequence Diagram ---');
    console.log(result.architecture.sequenceDiagram);
  }
};

testArchitect();
