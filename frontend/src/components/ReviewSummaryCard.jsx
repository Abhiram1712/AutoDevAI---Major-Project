import React from 'react';

/**
 * Reviewer & Security agent summary before human approval.
 */
export function ReviewSummaryCard({ reviewOutput, securityOutput, onReviewClick }) {
  if (!reviewOutput && !securityOutput) return null;

  const verdict = reviewOutput?.verdict || 'approved';
  const issues = reviewOutput?.issues || [];
  const riskScore = securityOutput?.riskScore ?? 0;

  const criticalIssues = issues.filter(i => i.severity === 'critical');
  const majorIssues = issues.filter(i => i.severity === 'major');
  const minorIssues = issues.filter(i => i.severity === 'minor' || i.severity === 'suggestion');

  return (
    <div style={{
      background: 'var(--bg-card)',
      border: '1px solid var(--border-light)',
      borderRadius: 10,
      padding: '12px 16px',
      marginBottom: 12,
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 16 }}>🛡️</span>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
            Automated Code Review
          </span>
        </div>
        <span className={`badge ${verdict === 'approved' ? 'badge-green' : verdict === 'needs_rework' ? 'badge-red' : 'badge-yellow'}`}>
          {verdict.replace(/_/g, ' ').toUpperCase()}
        </span>
      </div>

      <div style={{ display: 'flex', gap: 14, fontSize: 12, flexWrap: 'wrap' }}>
        <span style={{ color: criticalIssues.length > 0 ? 'var(--red)' : 'var(--green)', display: 'flex', alignItems: 'center', gap: 4 }}>
          {criticalIssues.length === 0 ? '✓' : '⚠'} {criticalIssues.length} Critical
        </span>
        <span style={{ color: majorIssues.length > 0 ? 'var(--yellow)' : 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}>
          {majorIssues.length === 0 ? '✓' : '⚠'} {majorIssues.length} Major
        </span>
        <span style={{ color: riskScore > 5 ? 'var(--red)' : 'var(--green)', display: 'flex', alignItems: 'center', gap: 4 }}>
          {riskScore <= 5 ? '✓' : '⚠'} Risk Score: {riskScore}/10
        </span>
      </div>

      {reviewOutput?.summary && (
        <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          {reviewOutput.summary}
        </div>
      )}
    </div>
  );
}
