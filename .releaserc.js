//import envCi from "env-ci";
//const branch = "dev"
//import commitTypes from "./.releaserc-commits.cjs";
//const commitTypes = require("./.releaserc-commits.json");

// Works
//const commitTypes = await import("./.releaserc-commits.cjs").then(m => m.default);

import commitTypes from './.releaserc-commits.cjs'
const branch = process.env.CI_COMMIT_BRANCH

const config = {
  branches: [
    'main',
    {
      name: 'feat/*',
      prerelease: "${name.replace(/^feat\\//g, 'feat-')}",
    },
  ],
  plugins: [
    '@semantic-release/npm',
    '@main/semantic-release-mattermost',
    [
      'semantic-release-chrome',
      {
        'extensionId': 'ffinancpjakjcadlpiohnjncgleefmpj',
        'asset': 'vaultcreds.zip',
      },
    ],
    [
      '@semantic-release/commit-analyzer',
      {
        preset: 'conventionalcommits',
        releaseRules: './.releaserc-rules.cjs',
      },
    ],
    [
      '@semantic-release/release-notes-generator',
      {
        preset: 'conventionalcommits',
        presetConfig: {
          types: commitTypes,
        },
      },
    ],
    [
      '@semantic-release/git',
      {
        assets: ['package.json', 'package-lock.json', 'manifest.json'],
        message:
          'chore(Release): ${nextRelease.version} \n\n${nextRelease.notes}',
      },
    ],
  ],
}

const isPrereleaseBranch = config.branches.some(
  (b) =>
    typeof b === 'object' &&
    branch.includes(b.name.slice(0, -1)) &&
    b.prerelease
)

if (!isPrereleaseBranch) {
  config.plugins.push(
    '@semantic-release/changelog',
    // [
    //   'semantic-release-chrome',
    //   {
    //     'extensionId': 'ffinancpjakjcadlpiohnjncgleefmpj',
    //     'asset': 'vaultcreds.zip',
    //   },
    // ],
    '@semantic-release/gitlab',
    [
      '@semantic-release/git',
      {
        assets: [
          'package.json',
          'package-lock.json',
          'manifest.json',
          'CHANGELOG.md',
        ],
        message:
          'chore(Release): ${nextRelease.version} [skip ci]\n\n${nextRelease.notes}',
      },
    ]
  )
}

export default config
