import type { WholeAreaOutlook } from '../data/seasonal';

const counts = new Intl.NumberFormat('en-US', {maximumFractionDigits:0});
const monthYear = new Intl.DateTimeFormat('en-US', {month:'short', year:'numeric', timeZone:'UTC'});

export default function SeasonalIssuedSeasons({outlook}: {outlook: WholeAreaOutlook}) {
  return <details className="seasonal-issued-seasons">
    <summary>Four-season outlook · December {outlook.year - 1} to November {outlook.year}</summary>
    <p>Issued {outlook.issue} using reports through {outlook.data_through}. Each three-month total uses the method selected for that lead.</p>
    <div><table>
      <caption>Whole-area reported group-days</caption>
      <thead><tr><th scope="col">Season</th><th scope="col">Selected method</th>
        <th scope="col">Expected</th><th scope="col">90% range</th><th scope="col">Historical coverage</th></tr></thead>
      <tbody>{outlook.seasons.map(row=><tr key={row.start}>
        <th scope="row">{row.season.charAt(0).toUpperCase()+row.season.slice(1)}<small>
          {monthYear.format(new Date(row.start))} – {monthYear.format(new Date(row.through))}</small></th>
        <td>{row.method}</td><td>{counts.format(row.expected)}</td>
        <td>{counts.format(row.lower)} – {counts.format(row.upper)}</td><td>{row.covered} of {row.targets}</td>
      </tr>)}</tbody>
    </table></div>
  </details>;
}
