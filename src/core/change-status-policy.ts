import type { PlanningHome } from './planning-home.js';

export interface PlanningHomeSummary {
  kind: 'repo';
  root: string;
  changesDir: string;
  defaultSchema: string;
}

export interface ActionContext {
  mode: 'repo-local';
  sourceOfTruth: 'repo';
  planningArtifacts: readonly string[];
  linkedContext: Array<{ name: string }>;
  allowedEditRoots: string[];
  requiresAffectedAreaSelection: boolean;
  constraints: string[];
}

export interface ChangeStatusPolicyArtifact {
  id: string;
  status: 'done' | 'skipped' | 'ready' | 'blocked';
}

export interface ChangeNextStepsInput {
  changeName: string;
  artifactStatuses: ChangeStatusPolicyArtifact[];
  allArtifactsComplete: boolean;
  /** Selected store id; next-step commands must carry it. */
  storeId?: string;
}

export interface ActionContextInput {
  projectRoot: string;
  artifactIds: string[];
  /**
   * Set when the root is a store: the store holds the planning artifacts,
   * and `implementationRoot` is the project that declares it, if any.
   */
  store?: { id: string; implementationRoot?: string };
}

/**
 * @ensures (result === undefined) === (planningHome === undefined)
 * @ensures !result || !planningHome || result.root === planningHome.root && result.changesDir === planningHome.changesDir && result.defaultSchema === planningHome.defaultSchema
 */
export function summarizePlanningHome(
  planningHome: PlanningHome | undefined
): PlanningHomeSummary | undefined {
  if (!planningHome) {
    return undefined;
  }

  return {
    kind: planningHome.kind,
    root: planningHome.root,
    changesDir: planningHome.changesDir,
    defaultSchema: planningHome.defaultSchema,
  };
}

/**
 * @ensures result.planningArtifacts.length === input.artifactIds.length
 * @ensures result.constraints.length === 1 && result.allowedEditRoots.includes(input.projectRoot)
 */
export function buildActionContext(input: ActionContextInput): ActionContext {
  const scope = editScope(input);
  // Keys stay in the published contract order.
  return {
    mode: 'repo-local',
    sourceOfTruth: 'repo',
    planningArtifacts: input.artifactIds,
    linkedContext: [],
    allowedEditRoots: scope.allowedEditRoots,
    requiresAffectedAreaSelection: false,
    constraints: scope.constraints,
  };
}

/**
 * A store holds planning artifacts only. The CLI does not route tasks to
 * repos, so it names the declaring project on the current path as the edit
 * root and has the agent ask before going anywhere else (#2013).
 * @ensures result.constraints.length === 1
 * @ensures result.allowedEditRoots.includes(input.projectRoot)
 * @ensures input.store !== undefined || result.allowedEditRoots.length === 1
 * @ensures !input.store?.implementationRoot || result.allowedEditRoots.length === 2 && result.allowedEditRoots[0] === input.store.implementationRoot
 */
function editScope(input: ActionContextInput): Pick<ActionContext, 'allowedEditRoots' | 'constraints'> {
  if (!input.store) {
    return {
      allowedEditRoots: [input.projectRoot],
      constraints: ['Repo-local change artifacts and implementation edits are scoped to this project.'],
    };
  }

  const planning = `Change artifacts live in store '${input.store.id}' (${input.projectRoot}).`;
  const { implementationRoot } = input.store;
  if (implementationRoot) {
    return {
      allowedEditRoots: [implementationRoot, input.projectRoot],
      constraints: [
        `${planning} Implementation edits go in ${implementationRoot}, the project on the current path that declares this store; ask the user before editing any other repository.`,
      ],
    };
  }

  return {
    allowedEditRoots: [input.projectRoot],
    constraints: [
      `${planning} OpenSpec could not determine which repository implements this change; ask the user which repository to edit, and make implementation edits there.`,
    ],
  };
}

/**
 * The one next action for a change, in both the forms the CLI needs.
 *
 * `sentence` is what the JSON `nextSteps` contract publishes; `command` is the
 * bare command the text surface prints. Both are built here so the two
 * surfaces can never name a different next step.
 */
export interface ChangeNextStep {
  /** Ready-to-run command, including any `--store` flag. */
  command: string;
  /** Sentence form carried by the JSON `nextSteps` array. */
  sentence: string;
}

/**
 * The next action, if one is available.
 * @ensures (result === undefined) === (!input.allArtifactsComplete && input.artifactStatuses.every((artifact) => artifact.status !== 'ready'))
 * @ensures result === undefined || result.command.startsWith('openspec instructions ') && result.command.endsWith(' --json')
 * @ensures result === undefined || result.command.includes(` --change "${input.changeName}"`)
 * @ensures result === undefined || !input.storeId || result.command.includes(` --store ${input.storeId}`)
 * @ensures result === undefined || result.sentence.includes(result.command)
 * @ensures result === undefined || result.sentence.includes('Run openspec instructions ')
 * @ensures result === undefined || input.artifactStatuses.length > 0 || result.command.startsWith('openspec instructions apply ')
 * @ensures result === undefined || input.artifactStatuses.length === 0 || input.artifactStatuses[0].status !== 'ready' || result.command.includes(` ${input.artifactStatuses[0].id} `)
 */
export function resolveNextStep(input: ChangeNextStepsInput): ChangeNextStep | undefined {
  const readyArtifact = input.artifactStatuses.find((artifact) => artifact.status === 'ready');
  const storeFlag = input.storeId ? ` --store ${input.storeId}` : '';

  if (readyArtifact) {
    const command = `openspec instructions ${readyArtifact.id} --change "${input.changeName}"${storeFlag} --json`;
    return { command, sentence: `Run ${command} before writing that artifact.` };
  }

  if (input.allArtifactsComplete) {
    const command = `openspec instructions apply --change "${input.changeName}"${storeFlag} --json`;
    return {
      command,
      sentence: `All planning artifacts are complete. Run ${command} to inspect implementation progress.`,
    };
  }

  return undefined;
}

/**
 * @ensures result.length === (input.allArtifactsComplete || input.artifactStatuses.some((artifact) => artifact.status === 'ready') ? 1 : 0)
 * @ensures result.every((step) => step.includes('Run openspec instructions '))
 */
export function buildNextSteps(input: ChangeNextStepsInput): string[] {
  const step = resolveNextStep(input);
  return step ? [step.sentence] : [];
}
