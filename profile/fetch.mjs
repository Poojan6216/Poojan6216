// Reads public GitHub data for the cards and saves it to profile/data/github.json.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { localDate } from './lib/data.mjs';

const DIR = import.meta.dirname;
const cfg = JSON.parse(await readFile(join(DIR, 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('fetch: GITHUB_TOKEN is not set, so nothing was fetched. The cards will show sample data.');
  process.exit(0);
}

async function gql(query, variables = {}) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.errors) throw new Error(`GitHub GraphQL ${res.status}: ${JSON.stringify(body.errors ?? body).slice(0, 500)}`);
  return body.data;
}

const LEVEL = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
const login = cfg.username;

const { user } = await gql(
  `query($login: String!) {
    user(login: $login) {
      createdAt
      followers { totalCount }
      pullRequests { totalCount }
      issues { totalCount }
      contributionsCollection {
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount contributionLevel } }
        }
      }
    }
  }`,
  { login },
);

// Public repos the user owns. Forks count toward "repos" but not toward stars or languages.
const repos = [];
for (let after = null; ; ) {
  const { user: u } = await gql(
    `query($login: String!, $after: String) {
      user(login: $login) {
        repositories(first: 100, after: $after, ownerAffiliations: OWNER, privacy: PUBLIC) {
          pageInfo { hasNextPage endCursor }
          nodes { name isFork isArchived pushedAt stargazerCount languages(first: 20) { edges { size node { name color } } } }
        }
      }
    }`,
    { login, after },
  );
  repos.push(...u.repositories.nodes);
  if (!u.repositories.pageInfo.hasNextPage) break;
  after = u.repositories.pageInfo.endCursor;
}

// All-time commits: contributionsCollection covers at most a year, so ask once per year.
const first = new Date(user.createdAt).getUTCFullYear();
const now = new Date();
const years = [];
for (let y = first; y <= now.getUTCFullYear(); y++) years.push(y);
const perYear = await gql(
  `query($login: String!) { user(login: $login) { ${years
    .map((y) => `y${y}: contributionsCollection(from: "${y}-01-01T00:00:00Z", to: "${y === now.getUTCFullYear() ? now.toISOString() : `${y}-12-31T23:59:59Z`}") { totalCommitContributions }`)
    .join(' ')} } }`,
  { login },
);
const commits = years.reduce((s, y) => s + perYear.user[`y${y}`].totalCommitContributions, 0);

const languages = new Map();
for (const r of repos.filter((r) => !r.isFork)) {
  for (const { size, node } of r.languages.edges) {
    const cur = languages.get(node.name) ?? { name: node.name, color: node.color, size: 0 };
    cur.size += size;
    languages.set(node.name, cur);
  }
}

// "Currently working on": the public repo you pushed to most recently. The profile repo itself is
// skipped (the daily refresh pushes to it), as are forks, archived repos and config.now.ignore.
const ignore = new Set([login, ...(cfg.now?.ignore ?? [])].map((n) => n.toLowerCase()));
const latest = repos
  .filter((r) => !r.isFork && !r.isArchived && !ignore.has(r.name.toLowerCase()))
  .sort((a, b) => (a.pushedAt < b.pushedAt ? 1 : -1))[0];

const calendar = user.contributionsCollection.contributionCalendar.weeks
  .flatMap((w) => w.contributionDays)
  .map((d) => ({ date: d.date, count: d.contributionCount, level: LEVEL[d.contributionLevel] ?? 0 }));

const data = {
  sample: false,
  login,
  fetchedAt: localDate(now, cfg.timezone),
  totals: {
    commits,
    prs: user.pullRequests.totalCount,
    issues: user.issues.totalCount,
    stars: repos.filter((r) => !r.isFork).reduce((s, r) => s + r.stargazerCount, 0),
    repos: repos.length,
    followers: user.followers.totalCount,
  },
  languages: [...languages.values()].sort((a, b) => b.size - a.size),
  calendar,
  current: latest ? { repo: latest.name, pushedAt: latest.pushedAt } : null,
};

await mkdir(join(DIR, 'data'), { recursive: true });
await writeFile(join(DIR, 'data', 'github.json'), `${JSON.stringify(data, null, 2)}\n`);
const T = data.totals;
console.log(
  `fetch: ${login}: ${T.commits} commits, ${T.prs} PRs, ${T.issues} issues, ${T.stars} stars, ${T.repos} repos, ` +
    `${calendar.reduce((s, d) => s + d.count, 0)} contributions in the last year. ` +
    `Latest push: ${data.current ? `${data.current.repo} (${data.current.pushedAt})` : 'none'}.`,
);
