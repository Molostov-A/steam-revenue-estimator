'use strict';

function computeConfidence({ mode, sourceCount, diverged, manualVsSource, rankAbove1000 }) {
  if (mode === 'manual') {
    return (manualVsSource || rankAbove1000) ? 'low' : 'high';
  }
  if (sourceCount === 1 || diverged || rankAbove1000) return 'low';
  return 'medium';
}

module.exports = { computeConfidence };
