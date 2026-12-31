/**
 * MVC Controller: AssessmentController
 * Orchestrates fitness test catalog, benchmark evaluation, trial session recording,
 * and offline-first synchronization with remote cloud storage.
 */

import { 
  getTestsFromLocalDb, 
  getTestById, 
  calculateBenchmarkTier, 
  formatGenderBenchmark 
} from '../models/TestDefinitionModel';
import { 
  saveSessionLocally, 
  getSessionHistory 
} from '../models/SessionModel';
import { syncPendingSessions as syncSessionsViaService } from '../services/sessionSync';

export const AssessmentController = {
  /**
   * Retrieves all active test definitions, optionally filtered by category.
   */
  async getTests(categoryFilter = null) {
    const tests = await getTestsFromLocalDb();
    if (!categoryFilter || categoryFilter === 'All') {
      return tests;
    }
    return tests.filter(t => t.category?.toLowerCase() === categoryFilter.toLowerCase());
  },

  /**
   * Retrieves full test details including benchmarks and instructions.
   */
  async getTestDetails(testId) {
    if (!testId) return null;
    return await getTestById(testId);
  },

  /**
   * Evaluates performance score against standardized athletic benchmarks.
   */
  evaluatePerformance(testData, score, gender = 'male') {
    return calculateBenchmarkTier(score, testData, gender);
  },

  /**
   * Returns formatted benchmark strings for UI display cards.
   */
  getDisplayBenchmarks(testData, gender = 'male') {
    return formatGenderBenchmark(testData, gender);
  },

  /**
   * Records a completed test session to local SQLite database.
   */
  async recordSession(sessionData) {
    const { userId, exerciseType } = sessionData || {};
    if (!userId || !exerciseType) {
      throw new Error('User ID and exercise type are required to record a session.');
    }

    const sessionRecord = await saveSessionLocally(sessionData);

    // Attempt non-blocking background sync if connected
    this.syncPendingSessions(userId).catch(err => {
      console.log('[AssessmentController] Background sync queued for next online window.');
    });

    return sessionRecord;
  },

  /**
   * Retrieves past assessment sessions for a specific user.
   */
  async getUserSessionHistory(userId) {
    if (!userId) return [];
    return await getSessionHistory(userId);
  },

  /**
   * Syncs pending offline sessions via the central sessionSync service
   * (ingesting to FastAPI Backend and mirroring to Firestore safely).
   */
  async syncPendingSessions(userId, options = {}) {
    return await syncSessionsViaService(userId, options);
  }
};
