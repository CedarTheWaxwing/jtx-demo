// A Cloudflare Worker that starts the Snapshot save on time.
//
// GitHub runs scheduled workflows late, or skips them, on small repositories. A request to run a
// workflow starts it straight away, so this sends one every 2 hours on Cloudflare's timer, which fires
// on time. GitHub's own schedule stays on as a backup and skips itself when this has already saved.
//
// Set up in the Cloudflare dashboard (README, "Save timer"):
// - Secret GITHUB_TOKEN: a fine-grained token for this one repository with only "Actions: read and write".
// - Cron trigger: 23 */2 * * *
// It answers no web requests, so its address does nothing for anyone who finds it.

const REPO = 'CedarTheWaxwing/jtx-demo'
const WORKFLOW = 'snapshot.yml'

export default {
  async scheduled(_event, env) {
    const answer = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        'User-Agent': 'save-timer',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({ ref: 'main' }),
    })
    // 204 means GitHub has started it. Anything else shows as a failed run in the Worker's logs:
    // 401 is an expired or wrong token, 403 a token without the Actions permission, 404 the wrong repository.
    if (answer.status !== 204) throw new Error(`GitHub answered ${answer.status}: ${await answer.text()}`)
  },

  async fetch() {
    return new Response('Nothing here.', { status: 404 })
  },
}
