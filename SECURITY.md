# Security & Secret Management

This project detected exposed secrets (OpenAI key, DB connection, Clerk secret). Please follow these steps immediately:

1. Rotate exposed keys and credentials
   - Revoke the current OpenAI API key and create a new one in the OpenAI dashboard.
   - Rotate Clerk API keys and any database passwords or user credentials that may have been exposed.

2. Store secrets securely
   - Locally: use `.env.local` for local development (ensure it's added to `.gitignore`).
   - Deployment: set environment variables in your hosting provider (Vercel, Netlify, Railway, etc.) using their secret management UI.

3. Remove secrets from version control
   - Never commit secret keys. If they were committed, remove them from git history (use `git filter-repo` or `git filter-branch`), or rotate the keys and re-deploy.

4. Prevent accidental commits
   - Add `.env` and `.env.local` to `.gitignore` if not already ignored.
   - Consider using pre-commit hooks to scan for API keys (e.g., `git-secrets` or `detect-secrets`).

5. Monitoring and alerts
   - Set up alerts for unusual usage (OpenAI, Clerk, DB access) to detect abuse quickly.

6. Reference
   - Vercel: https://vercel.com/docs/concepts/projects/environment-variables
   - Netlify: https://docs.netlify.com/configure-builds/environment-variables/
   - OpenAI: https://platform.openai.com/account/api-keys

If you'd like, I can help automate checking for committed secrets and add a simple pre-commit hook to detect them.