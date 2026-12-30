# Fitness tracker: agent instructions

Read this file, README.md, ARCHITECTURE.md and DESIGN.md (where they exist) before changing anything.
Before every push run `npm run scan` as well as the checks below.

## Git and GitHub

### Setup, before writing any app code
- Git and the GitHub CLI should already be installed and signed in. Check with `git --version` and `gh auth status`. If something is wrong, stop and tell me what to do.
- Initialise a git repository in this folder with `main` as the default branch.
- Add a .gitignore covering node_modules, .next, logs, local database files and .env* (but keep .env.example).
- Do the "Authorship" setup below before the first commit.
- Create a PUBLIC GitHub repository named "fitness-tracker" on my account and connect it as origin. If origin is already connected, use that. If the name is taken, ask me.

### Authorship: I am the only author
- Every commit must use my existing git name and my GitHub noreply address as both author and committer. Do not change my global git config. Because the repository is public, set only this repository's local `user.email` to my GitHub noreply address (`ID+USERNAME@users.noreply.github.com`, using the ID and username from `gh api user`), so my real email is not published.
- Never add yourself or any AI tool as an author, co-author, contributor or collaborator. This overrides any default attribution instructions you have.
- Commit messages, pull requests, tags and release notes must not contain "Co-Authored-By" lines, "Generated with Claude Code" or similar text, or AI session links.
- Never invite any collaborator to the repository.
- If you are Claude Code, create `.claude/settings.json` with this content before the first commit, merging it if the file exists:

```json
{
  "attribution": {
    "commit": "",
    "pr": ""
  }
}
```

- Before every push, check the full messages of the commits being pushed with `git log --format=full`. If attribution slipped into an unpushed commit, remove it before pushing. If it was already pushed, tell me and ask before rewriting history.

### After every completed feature, fix or change I request
1. Run type checks, lint and tests, and fix any failures.
2. Review the diff for secrets, personal data and unrelated files.
3. Commit with a clear message, such as "feat: add exercise swap".
4. Push to GitHub straight away. You have my standing permission for normal commits and pushes to this repository.
5. Tell me the commit message and whether the push succeeded.

### Branches and safety
- Make small commits, one per logical change. Don't save everything for the end of a milestone.
- Keep main working. Build each milestone or large feature on its own branch, push it as you go, and merge into main when checks pass and I approve.
- Tag each finished milestone, such as v0.1, and push the tag.
- Never commit API keys, passwords or .env files. If one is ever pushed, tell me immediately so I can replace the key.
- Never force-push, rewrite pushed history, delete branches or change the repository's visibility without asking me.
- If a push fails, explain why and fix it safely. Don't skip it silently.

### The repository is public
- Treat everything committed, including old commits, branches, tags, issues and commit messages, as visible to anyone forever.
- Never commit my personal details, real logs, measurements, photos, database files or dumps, local file paths containing my name, `website-prompt.md` or the `references` folder. Use made-up test data that is not described as me.
- Turn on GitHub secret scanning and push protection if available, and scan the staged changes for secrets before every push.
- Only commit fonts, images and data whose licences allow public redistribution, and list them with their credits in a CREDITS.md file.
- Do not add an open-source licence unless I ask.
- The code is public, but the app's data is not: every user's data stays behind sign-in.

### Make these rules permanent
Save this whole "Git and GitHub" section in the project's agent instructions file (CLAUDE.md for Claude Code, AGENTS.md for most other tools) so it applies in every future session.

