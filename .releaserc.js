import envCi from 'env-ci'
import commitTypes from './.releaserc-commits.cjs'
import whatsNew from './.releaserc-whatsnew.cjs'
import { CHROME_PACKAGE, FIREFOX_PACKAGE } from './build/package.mjs'
import {
  prepare as packageExtension,
  publish as publishToStore,
  publishAmo,
  verifyAmo,
  verifyConditions as verifyStore,
} from './build/release.mjs'

// Same branch detection as semantic-release itself: CI variables in GitLab CI,
// the checked out git branch locally (e.g. `npm run release:dry`)
const { branch } = envCi()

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
// The item of the extension in the Chrome Web Store: the id of the extension
// and the id of the publisher account (neither is a secret)
const storeOptions = {
  extensionId: 'ffinancpjakjcadlpiohnjncgleefmpj',
  publisherId: '98272eef-85a0-47a8-bdd4-c93bcb43de9d',
}
// The packages of the release, attached to the GitLab release
const releaseAssets = [
  { path: CHROME_PACKAGE, label: 'Chrome extension (zip)', type: 'package' },
  {
    path: FIREFOX_PACKAGE,
    label: 'Firefox extension (zip, not signed)',
    type: 'package',
  },
]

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

// Match a branch name against a branch pattern like "feat/*" the way
// semantic-release does: the whole name must match and "*" does not cross "/"
function branchMatchesPattern(branchName, pattern) {
  const source = pattern
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^/]*')
  return new RegExp(`^${source}$`).test(branchName)
}

// An unknown branch (e.g. detached HEAD) is treated as a regular release branch
const isPrereleaseBranch = config.branches.some(
  (b) =>
    typeof b === 'object' &&
    b.prerelease &&
    branchMatchesPattern(branch ?? '', b.name)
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
  // Plugins run in this order within every step. The steps of build/release.mjs
  // are used as two inline plugins so that each sits where it belongs:
  // - prepare (writes the version into dist/manifest.json and zips the
  //   extension for Chrome and for Firefox) runs BEFORE the git plugin, so the
  //   bumped manifest is part of the single release commit
  // - publish (Chrome Web Store upload, the step that can fail) runs after the
  //   tag is pushed and the GitLab release exists
  // - the steps of addons.mozilla.org: the keys are checked with the other
  //   conditions, the Firefox variant is sent as the very last step
  // dist/whatsnew.json (the notes shown after an update) is written before the
  // zips, so the packages and the release commit both carry it
  config.plugins.push(
    '@semantic-release/changelog',
    [{ prepare: whatsNew.prepare }, {}],
    [
      { verifyConditions: verifyStore, prepare: packageExtension },
      storeOptions,
    ],
    [
      '@semantic-release/git',
      {
        assets: [
          'package.json',
          'package-lock.json',
          'dist/manifest.json',
          'dist/whatsnew.json',
          'CHANGELOG.md',
        ],
        message: releaseCommitMessage,
      },
    ],
    [
      '@semantic-release/gitlab',
      { assets: releaseAssets, ...(milestones.length ? { milestones } : {}) },
    ],
    [{ publish: publishToStore }, storeOptions],
    [{ verifyConditions: verifyAmo, publish: publishAmo }, {}]
  )
}

export default config
