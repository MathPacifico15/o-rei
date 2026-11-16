/** Historical men's European Cup/Champions League and Libertadores winners that
 * exist in O REI's club catalog. These are catalog IDs, never display names.
 * Reconcile this list when the catalog adds clubs or the real competitions end.
 * UEFA, winners through 2026:
 * https://www.uefa.com/uefachampionsleague/news/0275-1541637ad1db-88aeeefefefd-1000--all-time-honours-board/
 * CONMEBOL, historical overview through 2019 and 2020–25 updates:
 * https://cdn.conmebol.com/wp-content/uploads/documents/LIBERTADORES-2020-port.pdf
 * https://gol.conmebol.com/libertadores/pt-br/news/os-campeoes-da-conmebol-libertadores-que-irao-em-busca-de-uma-nova-coroa
 * https://gol.conmebol.com/sudamericana/es/news/copa-de-gigantes-los-campeones-de-la-conmebol-libertadores-que-disputaran-la-conmebol
 * The 2026 Libertadores final had not been played at this snapshot.
 */
export const CONTINENTAL_CHAMPION_IDS = {
  uefa: [
    'real-madrid', 'ita-sa-ac-milan', 'liverpool', 'ger-bl-bayern-munich',
    'barcelona', 'ned-a-ajax-amsterdam', 'inter', 'eng-pl-manchester-united',
    'eng-pl-chelsea', 'juventus', 'benfica', 'eng-pl-nottingham-forest',
    'psg', 'por-pl-fc-porto', 'dortmund', 'sco-a-celtic',
    'ger-bl-hamburg-sv', 'fra-l1-marseille',
    'eng-pl-aston-villa', 'ned-a-feyenoord-rotterdam',
    'ned-a-psv-eindhoven', 'eng-pl-manchester-city',
  ],
  conmebol: [
    'santos', 'gremio', 'corinthians', 'sao-paulo', 'palmeiras',
    'flamengo', 'bra-a-fluminense', 'bra-a-botafogo',
    'bra-a-atletico-mg', 'bra-a-cruzeiro', 'internacional',
    'bra-a-vasco-da-gama',
    'arg-lp-independiente', 'boca', 'river',
    'arg-lp-estudiantes-de-la-plata', 'arg-lp-racing-club',
    'arg-lp-san-lorenzo', 'arg-lp-velez-sarsfield',
    'arg-lp-argentinos-juniors',
    'uru-a-penarol', 'uru-a-nacional', 'par-a-club-olimpia',
    'col-a-atletico-nacional', 'col-a-once-caldas',
    'chi-a-colo-colo', 'ecu-a-liga-de-quito',
  ],
} as const;

export const CONTINENTAL_CHAMPION_ID_SET: ReadonlySet<string> = new Set([
  ...CONTINENTAL_CHAMPION_IDS.uefa, ...CONTINENTAL_CHAMPION_IDS.conmebol,
]);
