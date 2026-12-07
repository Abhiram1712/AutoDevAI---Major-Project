import { securityNode } from './nodes/security.js';
import dotenv from 'dotenv';
dotenv.config({ path: '../.env' });

const testSecurity = async () => {
  if (!process.env.OPENAI_API_KEY) {
    console.warn('\n⚠️ OPENAI_API_KEY is not set. Please set it to test the security agent.');
    return;
  }

  // Mock state with a vulnerable code snippet
  const mockState = {
    projectId: 'test_project_id',
    repositoryId: null,
    plan: {
      overview: 'Implement user login with JWT.',
    },
    repositoryAnalysis: {
      framework: 'Express',
      language: 'JavaScript',
      dependencies: ['jsonwebtoken', 'express'],
    },
    developerOutput: {
      summary: 'Added a login route that generates a JWT.',
      newFiles: [
        {
          path: 'backend/controllers/auth.js',
          description: 'Auth controller',
          content: `
import jwt from 'jsonwebtoken';

// Hardcoded secret for testing
const JWT_SECRET = "super_secret_dev_key_123"; 

export const login = (req, res) => {
  const { username, password } = req.body;
  // TODO: Add actual db check
  const query = "SELECT * FROM users WHERE username = '" + username + "' AND password = '" + password + "'";
  
  const token = jwt.sign({ username }, JWT_SECRET, { expiresIn: '1h' });
  res.json({ token });
};
`
        }
      ]
    }
  };

  console.log('Invoking Security Node...\n');
  const result = await securityNode(mockState);

  if (result.securityOutput) {
    const s = result.securityOutput;
    console.log('\n=== SECURITY SCAN RESULT ===');
    console.log(`Verdict:    ${s.verdict}`);
    console.log(`Risk Score: ${s.riskScore}/10`);
    console.log(`Summary:    ${s.summary}`);

    if (s.findings.length > 0) {
      console.log(`\nFindings (${s.findings.length}):`);
      s.findings.forEach((finding, i) => {
        console.log(`\n  [${finding.id}] [${finding.severity.toUpperCase()}] ${finding.category} — ${finding.title}`);
        console.log(`      File: ${finding.file}${finding.lineNumber ? `, Line ~${finding.lineNumber}` : ''}`);
        if (finding.cweId) console.log(`      CWE:  ${finding.cweId}`);
        console.log(`      Desc: ${finding.description}`);
        console.log(`      Fix:  ${finding.recommendation}`);
      });
    }

    if (s.immediateActions.length > 0) {
      console.log('\nImmediate Actions Required:');
      s.immediateActions.forEach(a => console.log(`  ! ${a}`));
    }
    
    if (s.attackSurface.length > 0) {
        console.log('\nAttack Surface:');
        s.attackSurface.forEach(a => console.log(`  - ${a}`));
    }
  } else {
    console.log(result);
  }
};

testSecurity();
