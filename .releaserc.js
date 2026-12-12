// The release config is shared by the projects, see @main/semantic-release-config.
// This file adds what the extension needs: the packages, the stores and the "What's new" file.
import envCi from 'env-ci'
import { createConfig } from '@main/semantic-release-config'
import whatsNew from './.releaserc-whatsnew.cjs'
import { CHROME_PACKAGE, FIREFOX_PACKAGE } from './build/package.mjs'
import {
  prepare as packageExtension,
  publish as publishToStore,
  publishAmo,
  verifyAmo,
  verifyConditions as verifyStore,
} from './build/release.mjs'

// The shared config reads the branch from CI_COMMIT_BRANCH. A local run
// (`npm run release:dry`) has none, so take the checked out git branch the way
// semantic-release does
process.env.CI_COMMIT_BRANCH ??= envCi().branch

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

export default createConfig({
  branches: [
    'main',
    {
      name: 'feat/*',
      prerelease: "${name.replace(/^feat\\//g, 'feat-')}",
    },
  ],
  // The files of the release commit of a stable release: the manifest with the
  // version and the notes shown after an update
  stableAssets: ['dist/manifest.json', 'dist/whatsnew.json'],
  gitlab: { assets: releaseAssets },
  plugins: {
    // Plugins run in this order within every step. The steps of build/release.mjs
    // are used as two inline plugins so that each sits where it belongs:
    // - prepare (writes the version into dist/manifest.json and zips the
    //   extension for Chrome and for Firefox) runs BEFORE the git plugin, so the
    //   bumped manifest is part of the single release commit
    // - dist/whatsnew.json (the notes shown after an update) is written before the
    //   zips, so the packages and the release commit both carry it
    stablePrepare: [
      [{ prepare: whatsNew.prepare }, {}],
      [
        { verifyConditions: verifyStore, prepare: packageExtension },
        storeOptions,
      ],
    ],
    // - publish (Chrome Web Store upload, the step that can fail) runs after the
    //   tag is pushed and the GitLab release exists
    // - the steps of addons.mozilla.org: the keys are checked with the other
    //   conditions, the Firefox variant is sent as the very last step
    stablePublish: [
      [{ publish: publishToStore }, storeOptions],
      [{ verifyConditions: verifyAmo, publish: publishAmo }, {}],
    ],
  },
})
