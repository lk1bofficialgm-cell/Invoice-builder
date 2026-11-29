# 🧠 Brain — your AI agent training camp

A sci-fi command base where you create AI agents, train them, and watch them work.

- **Agents** with their own personality, role, and **long-term memory**
- **Command Base**: a live map. Agents move between stations (Code Terminal, Data Archive, Holo Net, Fabricator, Sim Lab, Review Bay…) as they work, with a live log
- **Review Bay**: agents hand in work. You approve it, or send it back with a reason. Your reason becomes a lesson, and they redo it
- **Projects**: folders for files your agents make (code, images, docs). Stored in the database, no setup needed
- **Skills**: when an agent learns a repeatable process, it writes a Claude skill (`SKILL.md`). You approve it, then install it into Claude Code or download it for claude.ai
- **Shared brain**: things every agent knows
- **Connections**: MCP servers and webhooks your agents can use
- **Training data export**: your messages, corrections and review decisions as JSONL, for training your own model later

## How it works

**Claude Code is the engine. The app is the brain.**

Claude Code (on your Claude subscription) connects to the app through its built-in MCP server (`/api/mcp`). From Claude Code, you say things like *"become Nova and build a tiny space game"*. Claude Code then:

1. loads Nova's personality and memories,
2. moves Nova around the Command Base as it works (`set_status`),
3. saves files into a project,
4. hands the work in for your review and waits for your decision,
5. saves lessons and writes skills from what it learned.

**The Claude API is optional.** Add `ANTHROPIC_API_KEY` to turn on chatting with agents inside the app, the Builder chat, Reflect, and agents working on their own. New agents default to Claude Haiku 5.5 (cheap).

## Setup (free)

1. **Database**: create a free Postgres database at [Neon](https://neon.tech) and copy the connection string.
2. **Deploy**: import this repo at [vercel.com/new](https://vercel.com/new) and set these environment variables:

   | Variable | Required | What it is |
   | --- | --- | --- |
   | `DATABASE_URL` | ✅ | Postgres connection string |
   | `NEXTAUTH_SECRET` | ✅ | Random secret: `openssl rand -base64 32` |
   | `AUTH_PASSWORD` | ✅ | The password you log in with |
   | `BRAIN_API_KEY` | ✅ | Key Claude Code uses to connect: `openssl rand -hex 24` |
   | `ANTHROPIC_API_KEY` | optional | Turns on in-app chat and self-running agents |
   | `GITHUB_TOKEN`, `GITHUB_REPO`, `GITHUB_BRANCH` | optional | Lets the in-app Builder edit this app's code |

3. **Create the tables**: on your computer, put `DATABASE_URL` in `.env` and run:
   ```bash
   npm install
   npx prisma db push
   ```
4. **Connect Claude Code**: open the app → **Settings** and copy the `claude mcp add …` command. It looks like this:
   ```bash
   claude mcp add --transport http --scope user brain https://YOUR-APP.vercel.app/api/mcp \
     --header "Authorization: Bearer YOUR_BRAIN_API_KEY"
   ```
5. In Claude Code, try: *"Use the brain tools. Create an agent called Nova who builds small web games, then become Nova and make a test file in a Sandbox project and submit it for my review."*

## Local development

```bash
npm install
cp .env.example .env   # fill it in
npx prisma db push
npm run dev
```

## What Claude Code can do through the app

`list_agents` · `become_agent` · `create_agent` · `update_agent` · `link_agents` · `set_status` · `remember` · `get_memories` · `forget` · `list_projects` · `create_project` · `list_files` · `read_file` · `save_file` · `submit_for_review` · `check_review` · `list_reviews` · `create_skill` · `list_skills` · `get_skill` · `install_skills` · `list_connections` · `add_connection` · `run_agent_on_api`

## Notes

- **Skills on claude.ai**: download a skill's .zip from the Skills page and upload it in claude.ai → Settings → Capabilities → Skills.
- **Training your own model**: the export holds only your side (messages, corrections, decisions, teachings). Check Anthropic's terms before training a model on Claude's replies.
- **Costs**: hosting and the database are free on these plans (Vercel's free plan is for personal use). Claude Code work is covered by your subscription. The optional API is pay-per-use, with Haiku at a fraction of a cent per message.
