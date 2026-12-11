import { compareSurveySubmissionSchema } from "@/lib/compare/contract";
import {
  compareAccountRpc,
  compareUser,
  json,
  liveRoute,
  readBody,
  requireMasked,
} from "@/server/compare/live";

export async function POST(request: Request) {
  return liveRoute(async () => {
    const user = await compareUser();
    const survey = await readBody(request, compareSurveySubmissionSchema);
    requireMasked(survey.opinion);
    return json(
      await compareAccountRpc("submit_compare_survey", {
        ...user,
        p_source: survey.source,
        p_stars: survey.stars,
        p_opinion: survey.opinion || null,
      }),
    );
  });
}
