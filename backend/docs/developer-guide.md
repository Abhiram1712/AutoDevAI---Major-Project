# Developer Guide

## Project Structure
```text
/src
  /controllers
    health.controller.js
  /routes
    health.route.js
  app.js
/tests
  health.test.js
```

## Adding New Endpoints
1. Create a new controller in `/src/controllers`.
2. Define the route in a new or existing file in `/src/routes`.
3. Mount the route in `app.js`.

## Coding Conventions
- Use ES6+ syntax.
- Keep controllers focused on request/response handling.
- Always include unit tests for new features.

## Running Tests
To run the test suite, use the following command:
```bash
npm test
```

## Contributing
1. Create a feature branch: `git checkout -b feature/your-feature-name`
2. Commit your changes.
3. Open a Pull Request.
4. Ensure all tests pass before requesting a review.
