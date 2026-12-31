/**
 * MVC Controller: SportController
 * Manages sports catalog, sub-event mapping, and AI talent identification recommendations.
 */

import { 
  getSportsFromLocalDb, 
  getSportById, 
  getTestsForSport, 
  sportsImageMap 
} from '../models/SportModel';

export const SportController = {
  /**
   * Retrieves all sports available in the catalog.
   */
  async getAllSports() {
    return await getSportsFromLocalDb();
  },

  /**
   * Retrieves a sport by ID with sub-events and required tests.
   */
  async getSportDetails(sportId) {
    if (!sportId) return null;
    return await getSportById(sportId);
  },

  /**
   * Returns list of required test IDs for a specific sport.
   */
  getRequiredTests(sportId) {
    return getTestsForSport(sportId);
  },

  /**
   * Gets image asset or URL for a given sport ID.
   */
  getSportImage(sportId) {
    return sportsImageMap[sportId] || '';
  },

  /**
   * Generates AI sports potential matches based on user's assessment profile.
   *
   * @param {object} profile - Athlete profile
   * @param {object} metrics - Assessment metrics & personal bests
   * @returns {object} Recommendations and suitability matches
   */
  generateRecommendations(profile, metrics) {
    const hasData = Boolean(metrics?.hasSessions || metrics?.totalTests > 0);
    const primarySport = profile?.primarySport || 'Cricket';

    const isDataSufficient = Boolean(metrics?.isDataSufficient && (metrics?.detailedRecommendations?.length > 0 || metrics?.rankedSports?.length > 0));
    const detailed = metrics?.detailedRecommendations || metrics?.rankedSports || [];

    if (!hasData || !isDataSufficient || detailed.length === 0) {
      return {
        hasData: hasData,
        isDataSufficient: false,
        rulesVersion: metrics?.rulesVersion || 'v1.0.0',
        methodology: 'provisional_rules',
        primaryRecommendation: null,
        secondaryMatches: [],
        roadmap: [
          { title: 'Complete assessments across 2+ fitness domains', status: 'in_progress' },
          { title: 'Review provisional sport suitability match', status: 'upcoming' },
          { title: 'Share verified scorecard with coaches', status: 'upcoming' }
        ],
        insufficientDataReason: metrics?.insufficientDataReason || 'Complete tests in at least 2 distinct fitness domains to generate evidence-based sports recommendations.'
      };
    }

    const primaryRec = detailed[0];
    const secondaryRecs = detailed.slice(1, 4);

    return {
      hasData: true,
      isDataSufficient: true,
      rulesVersion: metrics?.rulesVersion || 'v1.0.0',
      methodology: 'provisional_rules',
      disclaimer: metrics?.disclaimer || 'Provisional physical fitness match against documented demands. Not a probability of athletic success.',
      primaryRecommendation: {
        title: primaryRec.sportName || primaryRec.sportId,
        tier: primaryRec.tier || 'Developing Candidate',
        matchScore: `${primaryRec.matchPercent || primaryRec.provisionalFitScore}%`,
        strengths: primaryRec.strengths || ['Baseline established'],
        rationale: primaryRec.reason || primaryRec.rationale || 'High fitness attribute alignment with sport demands.',
        completeness: primaryRec.completeness,
        missingTests: primaryRec.missingEssentialTests || []
      },
      secondaryMatches: secondaryRecs.map(rec => ({
        title: rec.sportName || rec.sportId,
        matchScore: `${rec.matchPercent || rec.provisionalFitScore}%`,
        suitability: rec.tier || 'Developing Candidate',
        icon: rec.icon || 'emoji-events',
        completeness: rec.completeness
      })),
      roadmap: [
        { title: 'Assessment Battery Verified', status: 'completed' },
        { title: 'Targeted Skill & Technique Training', status: 'in_progress' },
        { title: 'Talent Search Selection Trial', status: 'upcoming' }
      ]
    };
  }
};
