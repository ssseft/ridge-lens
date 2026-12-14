package org.ridgelens.analysis.snapshot.service;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.List;
import org.junit.jupiter.api.Test;

class AnalysisSnapshotRankingServiceTest {
  @Test
  void equalValuesHaveCompetitionRanksIncludingSignedZero() {
    assertEquals(
        List.of(1, 1, 3, 3, 5),
        AnalysisSnapshotRankingService.competitionRanks(List.of(0.5, 0.5, 0.0, -0.0, -0.5)));
  }
}
