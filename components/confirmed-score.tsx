/** The newest committed value is rendered immediately; its accent can restart independently. */
export function ConfirmedScore({ home, away, separator = "–" }: {
  home: number;
  away: number;
  separator?: string;
}) {
  return <span key={`${home}:${away}`} className="ui-score-confirmed">{home}{separator}{away}</span>;
}
