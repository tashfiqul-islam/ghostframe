import { RuleConfigSeverity, type UserConfig } from '@commitlint/types'

const ERROR = RuleConfigSeverity.Error
const DISABLED = RuleConfigSeverity.Disabled

/** The login GitHub gives Dependabot as a pull request's author. */
const DEPENDABOT = 'dependabot[bot]'

/**
 * The rules for a title. Squash merges take the PR title, so the PR title check and the commit-msg hook share them.
 * Dependabot writes its titles (its wording, the directory, the group), so its header may run past the limit; its type
 * and scope still count, because they drive the changelog and the labels. `author` is the PR's author; the commit-msg
 * hook has none.
 * @param author the pull request author's login
 * @returns the commitlint config
 */
export function configFor(author: string | undefined): UserConfig {
  return {
    extends: ['@commitlint/config-conventional'],
    rules: {
      'type-enum': [ERROR, 'always', ['feat', 'fix', 'perf', 'refactor', 'test', 'docs', 'style', 'build', 'ci', 'chore', 'revert', 'security']],
      'scope-enum': [ERROR, 'always', ['hooks', 'theme', 'tests', 'deps', 'actions', 'ci', 'docs', 'release', 'tooling', 'cockpit', 'statusline', 'site']],
      'header-max-length': [author === DEPENDABOT ? DISABLED : ERROR, 'always', 100],
      'body-max-line-length': [ERROR, 'always', 100]
    }
  }
}

const config: UserConfig = configFor(process.env['PR_AUTHOR'])

export default config
