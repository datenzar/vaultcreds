import commitTypes from "./.releaserc-commits.cjs";
const branch = process.env.CI_COMMIT_BRANCH

const config = {
    branches: [
        "main",
        {
          name: "dev",
          prerelease: true
        }
      ],
    plugins: [
        "@semantic-release/npm",
        "@main/semantic-release-mattermost",
        [
          '@semantic-release/git',
          {
            assets: ['package.json', 'package-lock.json'],
            message:
              "chore(Release): ${nextRelease.version} \n\n${nextRelease.notes}"
          },
        ],
        [
          "@semantic-release/commit-analyzer",
          {
            preset: 'conventionalcommits',
            releaseRules: "./.releaserc-rules.cjs"
          }
        ],
        [
          "@semantic-release/release-notes-generator",
          {
            preset: 'conventionalcommits',
            presetConfig: {
              types: commitTypes,
            }
          }
        ],
      ]
  }

const isPrereleaseBranch = config.branches.some(
    (b) => typeof b === 'object' && branch.includes(b.name.slice(0, -1)) && b.prerelease,
  )

if (!isPrereleaseBranch) {
    config.plugins.push(
        '@semantic-release/changelog',
        "@semantic-release/gitlab",
        [
          '@semantic-release/git',
          {
            assets: ['package.json', 'package-lock.json', 'CHANGELOG.md'],
            message:
              "chore(Release): ${nextRelease.version} \n\n${nextRelease.notes}"
          },
        ])
  }


export default config
