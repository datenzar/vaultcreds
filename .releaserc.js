//import envCi from "env-ci";
//const branch = "dev"
//import commitTypes from "./.releaserc-commits.cjs";
//const commitTypes = require("./.releaserc-commits.json");

// Works
//const commitTypes = await import("./.releaserc-commits.cjs").then(m => m.default);

import commitTypes from './.releaserc-commits.cjs'
import semanticReleaseChrome from 'semantic-release-chrome'
const branch = process.env.CI_COMMIT_BRANCH

// RELEASE_MILESTONE: exported from the release_milestone job input ("Run job"
// dialog) to link the release to that milestone; several titles separated by
// ";". Titles must match exactly, otherwise GitLab rejects the release.
const milestones = (process.env.RELEASE_MILESTONE || '')
  .split(';')
  .map((title) => title.trim())
  .filter(Boolean)
// Plain titles only: no template markers, should a plugin ever render its options
for (const title of milestones) {
  if (/<%|\$\{/.test(title)) {
    throw new Error(
      `RELEASE_MILESTONE: template markers are not allowed in "${title}"`
    )
  }
  // The GitLab releases API splits the milestones parameter by comma
  if (title.includes(',')) {
    throw new Error(
      `RELEASE_MILESTONE: commas are not allowed in "${title}", rename the milestone`
    )
  }
}

const releaseCommitMessage =
  'chore(Release): ${nextRelease.version} \n\n${nextRelease.notes}'
const chromeOptions = {
  extensionId: 'ffinancpjakjcadlpiohnjncgleefmpj',
  asset: 'vaultcreds.zip',
}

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
  ],
}

const isPrereleaseBranch = config.branches.some(
  (b) =>
    typeof b === 'object' &&
    branch.includes(b.name.slice(0, -1)) &&
    b.prerelease
)

if (isPrereleaseBranch) {
  config.plugins.push([
    '@semantic-release/git',
    {
      assets: ['package.json', 'package-lock.json'],
      message: releaseCommitMessage,
    },
  ])
} else {
  // Plugins run in this order within every step. semantic-release-chrome is
  // used as two inline plugins so that each of its steps sits where it belongs:
  // - prepare (writes the version into dist/manifest.json and zips the
  //   extension) runs BEFORE the git plugin, so the bumped manifest is part of
  //   the single release commit
  // - publish (Chrome Web Store upload, the step that can fail) runs LAST,
  //   after the tag is pushed and the GitLab release exists
  config.plugins.push(
    '@semantic-release/changelog',
    [
      {
        verifyConditions: semanticReleaseChrome.verifyConditions,
        prepare: semanticReleaseChrome.prepare,
      },
      chromeOptions,
    ],
    [
      '@semantic-release/git',
      {
        assets: [
          'package.json',
          'package-lock.json',
          'dist/manifest.json',
          'CHANGELOG.md',
        ],
        message: releaseCommitMessage,
      },
    ],
    ['@semantic-release/gitlab', milestones.length ? { milestones } : {}],
    [{ publish: semanticReleaseChrome.publish }, chromeOptions]
  )
}

export default config
