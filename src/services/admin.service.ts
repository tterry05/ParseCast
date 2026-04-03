import type {
  AdminConfigUpdateRequest,
  AdminCurationPickInput,
  AdminCurationPublishResponse,
  AdminCurationRunNowResponse,
  AdminOperationResponse,
  ApiResult,
} from "@/src/types";

import { AudioService } from "@/src/services/parsecast.service";

interface AdminEdgeFunctionContract {
  runAdminCurationNow(request: { dryRun: boolean }): Promise<ApiResult<AdminCurationRunNowResponse>>;
  publishAdminCurationPicks(request: {
    runId: string;
    picks: AdminCurationPickInput[];
  }): Promise<ApiResult<AdminCurationPublishResponse>>;
  invokeAdminConfigUpdate(request: AdminConfigUpdateRequest): Promise<ApiResult<AdminOperationResponse>>;
}

const edgeContract: AdminEdgeFunctionContract = {
  runAdminCurationNow: (request) => new AudioService().runAdminCurationNow(request),
  publishAdminCurationPicks: (request) => new AudioService().publishAdminCurationPicks(request),
  invokeAdminConfigUpdate: (request) => new AudioService().invokeAdminConfigUpdate(request),
};

export interface AdminCurationDraftPick {
  rank: number;
  title: string;
  subreddit: string;
  reason: string;
  episodeId?: string | null;
}

export interface SaveAdminRolloutSettingsRequest {
  requestedVoiceVariantGenerationEnabled: boolean;
  storageProbeEnabled: boolean;
  sessionDiagnosticsEnabled: boolean;
}

export interface SaveVoiceCacheSafetyRequest {
  freePostCharCap: number;
  proPostCharCap: number;
}

interface RunAdminActionResult {
  succeeded: true;
  message: string;
}

function parseOperationResult(result: ApiResult<AdminOperationResponse>): AdminOperationResponse {
  if (result.error) {
    throw new Error(result.error.detail ?? result.error.title);
  }
  return result.data;
}

export class AdminService {
  async runCurationNow(dryRun: boolean): Promise<AdminCurationRunNowResponse> {
    const result = await edgeContract.runAdminCurationNow({ dryRun });
    if (result.error) {
      throw new Error(result.error.detail ?? result.error.title);
    }
    return result.data;
  }

  async publishCurationPicks(runId: string, picks: AdminCurationDraftPick[]): Promise<AdminCurationPublishResponse> {
    const normalizedRunId = runId.trim();
    if (normalizedRunId.length === 0) {
      throw new Error("Run ID is required.");
    }

    const normalizedPicks: AdminCurationPickInput[] = picks.map((pick) => {
      const title = pick.title.trim();
      const subreddit = pick.subreddit.trim();
      const reason = pick.reason.trim();
      if (title.length === 0 || subreddit.length === 0 || reason.length === 0) {
        throw new Error(`Pick ${pick.rank} must include title, subreddit, and reason.`);
      }

      return {
        rank: pick.rank,
        title,
        subreddit,
        reason,
        episodeId: pick.episodeId?.trim().length ? pick.episodeId.trim() : null,
      };
    });

    const result = await edgeContract.publishAdminCurationPicks({
      runId: normalizedRunId,
      picks: normalizedPicks,
    });
    if (result.error) {
      throw new Error(result.error.detail ?? result.error.title);
    }
    return result.data;
  }

  async saveRolloutSettings(request: SaveAdminRolloutSettingsRequest): Promise<void> {
    await parseOperationResult(
      await edgeContract.invokeAdminConfigUpdate({
        key: "requested_voice_variant_generation_enabled",
        value: request.requestedVoiceVariantGenerationEnabled,
      })
    );
    await parseOperationResult(
      await edgeContract.invokeAdminConfigUpdate({
        key: "storage_probe_enabled",
        value: request.storageProbeEnabled,
      })
    );
    await parseOperationResult(
      await edgeContract.invokeAdminConfigUpdate({
        key: "session_diagnostics_enabled",
        value: request.sessionDiagnosticsEnabled,
      })
    );
  }

  async saveVoiceCacheSafety(request: SaveVoiceCacheSafetyRequest): Promise<void> {
    if (!Number.isInteger(request.freePostCharCap) || request.freePostCharCap <= 0) {
      throw new Error("Free plan post character cap must be a positive whole number.");
    }
    if (!Number.isInteger(request.proPostCharCap) || request.proPostCharCap <= 0) {
      throw new Error("Pro plan post character cap must be a positive whole number.");
    }
    if (request.proPostCharCap < request.freePostCharCap) {
      throw new Error("Pro plan post character cap cannot be lower than free plan cap.");
    }

    await parseOperationResult(
      await edgeContract.invokeAdminConfigUpdate({
        key: "free_post_char_cap",
        value: request.freePostCharCap,
      })
    );
    await parseOperationResult(
      await edgeContract.invokeAdminConfigUpdate({
        key: "pro_post_char_cap",
        value: request.proPostCharCap,
      })
    );
  }

  async executeAdminAction<TActionResult>(
    operation: () => Promise<TActionResult>,
    toSuccessMessage: (result: TActionResult) => string
  ): Promise<RunAdminActionResult> {
    const result = await operation();
    return {
      succeeded: true,
      message: toSuccessMessage(result),
    };
  }
}

