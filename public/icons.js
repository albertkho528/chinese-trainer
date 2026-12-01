const paths={
classroom:"M3 3h18v12H3z M12 15v6 M7 21l5-5 5 5 M6 7h8 M6 10h5",
home:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
learn:'M8 18h7a3 3 0 0 0 0-6H9a3.5 3.5 0 0 1 0-7h6 M5 15.5a2.5 2.5 0 1 0 .1 0z M18 2.5a2.5 2.5 0 1 0 .1 0z',
review:'m3 8 9-5 9 5-9 5z M3 12l9 5 9-5 M3 16l9 5 9-5',
hsk:'M6 4h12v17H6z M9 2h6v4H9z M8 12l2 2 5-5 M9 17h6',
arcade:'M8 7h8c3 0 4 2 5 7 1 6-1 7-4 4l-2-2H9l-2 2c-3 3-5 2-4-3 1-6 2-8 5-8z M8 10v5 M5.5 12.5h5 M16 11h.5 M18 14h.5',
live:'M6.8 4a3 3 0 1 0 .1 0z M16.7 5a2.6 2.6 0 1 0 .1 0z M1 20v-2a5.8 5.8 0 0 1 11.6 0v2 M15 13a5.5 5.5 0 0 1 7 5v2',
account:'M12 3a4 4 0 1 0 .1 0z M4 21a8 8 0 0 1 16 0',
menu:'M3 6h18 M3 12h18 M3 18h18',arrow:'M4 12h15m-6-6 6 6-6 6',next:'m9 5 7 7-7 7',
book:'M3 5c3-1 6 0 9 2 3-2 6-3 9-2v14c-4-1-6 0-9 2-3-2-5-3-9-2z M12 7v14',
sound:'M3 10h4l5-5v14l-5-5H3z M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',mute:'M3 10h4l5-5v14l-5-5H3z M16 9l5 6m0-6-5 6',check:'m4 12 5 5L20 6'};
export const icon=name=>'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(paths[name]||'')+'"/></svg>';
