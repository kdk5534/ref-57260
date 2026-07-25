// 뒷면 별자리 차트용 밝은 항성 카탈로그와 별자리 연결선 데이터 (좌표는 J2000)

export interface StarData {
  name?: string;
  /** 적경(시간 단위, [0,24)). */
  raHours: number;
  /** 적위(도). */
  decDeg: number;
  /** 겉보기 등급. */
  magnitude: number;
}

/**
 * 전천에서 대략 3.5등급까지의 주요 항성 146개.
 * 별자리 형태 유지에 꼭 필요한 별은 3등급보다 조금 어두워도 포함했다.
 */
export const BRIGHT_STARS: StarData[] = [
  // 큰곰자리 (북두칠성)
  { name: 'Dubhe', raHours: 11.062, decDeg: 61.751, magnitude: 1.79 },
  { name: 'Merak', raHours: 11.031, decDeg: 56.383, magnitude: 2.37 },
  { name: 'Phecda', raHours: 11.897, decDeg: 53.695, magnitude: 2.44 },
  { name: 'Megrez', raHours: 12.257, decDeg: 57.033, magnitude: 3.31 },
  { name: 'Alioth', raHours: 12.9, decDeg: 55.96, magnitude: 1.77 },
  { name: 'Mizar', raHours: 13.399, decDeg: 54.925, magnitude: 2.23 },
  { name: 'Alkaid', raHours: 13.792, decDeg: 49.313, magnitude: 1.86 },
  // 작은곰자리
  { name: 'Polaris', raHours: 2.53, decDeg: 89.264, magnitude: 1.98 },
  { name: 'Kochab', raHours: 14.845, decDeg: 74.156, magnitude: 2.08 },
  { name: 'Pherkad', raHours: 15.345, decDeg: 71.834, magnitude: 3.05 },
  // 카시오페이아자리
  { name: 'Caph', raHours: 0.153, decDeg: 59.15, magnitude: 2.27 },
  { name: 'Schedar', raHours: 0.675, decDeg: 56.537, magnitude: 2.24 },
  { name: 'Gamma Cassiopeiae', raHours: 0.945, decDeg: 60.717, magnitude: 2.47 },
  { name: 'Ruchbah', raHours: 1.43, decDeg: 60.235, magnitude: 2.68 },
  { name: 'Segin', raHours: 1.907, decDeg: 63.67, magnitude: 3.35 },
  // 케페우스자리
  { name: 'Alderamin', raHours: 21.31, decDeg: 62.585, magnitude: 2.45 },
  // 페르세우스자리
  { name: 'Mirfak', raHours: 3.405, decDeg: 49.861, magnitude: 1.79 },
  { name: 'Algol', raHours: 3.136, decDeg: 40.956, magnitude: 2.12 },
  { name: 'Zeta Persei', raHours: 3.902, decDeg: 31.884, magnitude: 2.85 },
  { name: 'Epsilon Persei', raHours: 3.964, decDeg: 40.01, magnitude: 2.89 },
  // 안드로메다자리
  { name: 'Alpheratz', raHours: 0.14, decDeg: 29.091, magnitude: 2.06 },
  { name: 'Delta Andromedae', raHours: 0.656, decDeg: 30.861, magnitude: 3.27 },
  { name: 'Mirach', raHours: 1.162, decDeg: 35.621, magnitude: 2.06 },
  { name: 'Almach', raHours: 2.065, decDeg: 42.33, magnitude: 2.1 },
  // 페가수스자리
  { name: 'Algenib', raHours: 0.221, decDeg: 15.184, magnitude: 2.83 },
  { name: 'Markab', raHours: 23.08, decDeg: 15.205, magnitude: 2.48 },
  { name: 'Scheat', raHours: 23.063, decDeg: 28.083, magnitude: 2.42 },
  { name: 'Enif', raHours: 21.736, decDeg: 9.875, magnitude: 2.38 },
  // 양자리
  { name: 'Hamal', raHours: 2.12, decDeg: 23.462, magnitude: 2.0 },
  { name: 'Sheratan', raHours: 1.911, decDeg: 20.808, magnitude: 2.64 },
  // 고래자리
  { name: 'Menkar', raHours: 3.038, decDeg: 4.09, magnitude: 2.53 },
  { name: 'Diphda', raHours: 0.727, decDeg: -17.987, magnitude: 2.04 },
  // 에리다누스자리
  { name: 'Achernar', raHours: 1.629, decDeg: -57.237, magnitude: 0.46 },
  { name: 'Cursa', raHours: 5.131, decDeg: -5.086, magnitude: 2.79 },
  // 황소자리
  { name: 'Aldebaran', raHours: 4.599, decDeg: 16.509, magnitude: 0.85 },
  { name: 'Elnath', raHours: 5.438, decDeg: 28.608, magnitude: 1.65 },
  { name: 'Alcyone', raHours: 3.791, decDeg: 24.105, magnitude: 2.87 },
  { name: 'Zeta Tauri', raHours: 5.627, decDeg: 21.143, magnitude: 3.0 },
  // 마차부자리
  { name: 'Capella', raHours: 5.278, decDeg: 45.998, magnitude: 0.08 },
  { name: 'Menkalinan', raHours: 5.992, decDeg: 44.947, magnitude: 1.9 },
  { name: 'Mahasim', raHours: 5.995, decDeg: 37.213, magnitude: 2.62 },
  { name: 'Hassaleh', raHours: 4.95, decDeg: 33.166, magnitude: 2.69 },
  // 오리온자리
  { name: 'Betelgeuse', raHours: 5.919, decDeg: 7.407, magnitude: 0.5 },
  { name: 'Rigel', raHours: 5.242, decDeg: -8.202, magnitude: 0.13 },
  { name: 'Bellatrix', raHours: 5.418, decDeg: 6.35, magnitude: 1.64 },
  { name: 'Mintaka', raHours: 5.533, decDeg: -0.299, magnitude: 2.23 },
  { name: 'Alnilam', raHours: 5.604, decDeg: -1.202, magnitude: 1.69 },
  { name: 'Alnitak', raHours: 5.679, decDeg: -1.943, magnitude: 1.77 },
  { name: 'Saiph', raHours: 5.796, decDeg: -9.67, magnitude: 2.06 },
  // 토끼자리
  { name: 'Arneb', raHours: 5.546, decDeg: -17.822, magnitude: 2.58 },
  { name: 'Nihal', raHours: 5.471, decDeg: -20.759, magnitude: 2.84 },
  // 큰개자리
  { name: 'Sirius', raHours: 6.752, decDeg: -16.716, magnitude: -1.46 },
  { name: 'Mirzam', raHours: 6.378, decDeg: -17.956, magnitude: 1.98 },
  { name: 'Wezen', raHours: 7.14, decDeg: -26.393, magnitude: 1.83 },
  { name: 'Adhara', raHours: 6.977, decDeg: -28.972, magnitude: 1.5 },
  { name: 'Aludra', raHours: 7.402, decDeg: -29.303, magnitude: 2.45 },
  // 작은개자리
  { name: 'Procyon', raHours: 7.655, decDeg: 5.225, magnitude: 0.34 },
  { name: 'Gomeisa', raHours: 7.453, decDeg: 8.289, magnitude: 2.89 },
  // 쌍둥이자리
  { name: 'Castor', raHours: 7.577, decDeg: 31.888, magnitude: 1.58 },
  { name: 'Pollux', raHours: 7.755, decDeg: 28.026, magnitude: 1.14 },
  { name: 'Alhena', raHours: 6.629, decDeg: 16.399, magnitude: 1.93 },
  { name: 'Mebsuta', raHours: 6.732, decDeg: 25.131, magnitude: 2.98 },
  { name: 'Tejat', raHours: 6.383, decDeg: 22.514, magnitude: 2.87 },
  // 용골자리
  { name: 'Canopus', raHours: 6.399, decDeg: -52.696, magnitude: -0.74 },
  { name: 'Miaplacidus', raHours: 9.22, decDeg: -69.717, magnitude: 1.67 },
  { name: 'Avior', raHours: 8.375, decDeg: -59.51, magnitude: 1.86 },
  { name: 'Aspidiske', raHours: 9.285, decDeg: -59.275, magnitude: 2.21 },
  { name: 'Theta Carinae', raHours: 10.716, decDeg: -64.394, magnitude: 2.76 },
  // 돛자리
  { name: 'Regor', raHours: 8.159, decDeg: -47.337, magnitude: 1.78 },
  { name: 'Delta Velorum', raHours: 8.745, decDeg: -54.709, magnitude: 1.96 },
  { name: 'Kappa Velorum', raHours: 9.369, decDeg: -55.011, magnitude: 2.5 },
  { name: 'Suhail', raHours: 9.133, decDeg: -43.433, magnitude: 2.21 },
  // 고물자리
  { name: 'Naos', raHours: 8.06, decDeg: -40.003, magnitude: 2.25 },
  // 바다뱀자리
  { name: 'Alphard', raHours: 9.46, decDeg: -8.659, magnitude: 1.98 },
  // 사자자리
  { name: 'Regulus', raHours: 10.139, decDeg: 11.967, magnitude: 1.35 },
  { name: 'Denebola', raHours: 11.818, decDeg: 14.572, magnitude: 2.14 },
  { name: 'Algieba', raHours: 10.333, decDeg: 19.842, magnitude: 2.08 },
  { name: 'Zosma', raHours: 11.235, decDeg: 20.524, magnitude: 2.56 },
  { name: 'Epsilon Leonis', raHours: 9.764, decDeg: 23.774, magnitude: 2.98 },
  { name: 'Chertan', raHours: 11.237, decDeg: 15.43, magnitude: 3.33 },
  // 남십자자리
  { name: 'Acrux', raHours: 12.443, decDeg: -63.099, magnitude: 0.77 },
  { name: 'Mimosa', raHours: 12.795, decDeg: -59.689, magnitude: 1.25 },
  { name: 'Gacrux', raHours: 12.519, decDeg: -57.113, magnitude: 1.63 },
  { name: 'Imai', raHours: 12.252, decDeg: -58.749, magnitude: 2.79 },
  // 켄타우루스자리
  { name: 'Rigil Kentaurus', raHours: 14.66, decDeg: -60.834, magnitude: -0.27 },
  { name: 'Hadar', raHours: 14.064, decDeg: -60.373, magnitude: 0.61 },
  { name: 'Menkent', raHours: 14.111, decDeg: -36.37, magnitude: 2.06 },
  { name: 'Gamma Centauri', raHours: 12.692, decDeg: -48.96, magnitude: 2.2 },
  { name: 'Epsilon Centauri', raHours: 13.665, decDeg: -53.466, magnitude: 2.3 },
  { name: 'Eta Centauri', raHours: 14.592, decDeg: -42.158, magnitude: 2.31 },
  // 까마귀자리
  { name: 'Gienah Corvi', raHours: 12.263, decDeg: -17.542, magnitude: 2.59 },
  { name: 'Algorab', raHours: 12.498, decDeg: -16.516, magnitude: 2.95 },
  { name: 'Kraz', raHours: 12.573, decDeg: -23.397, magnitude: 2.65 },
  { name: 'Epsilon Corvi', raHours: 12.169, decDeg: -22.62, magnitude: 3.0 },
  // 처녀자리
  { name: 'Spica', raHours: 13.42, decDeg: -11.161, magnitude: 0.97 },
  { name: 'Porrima', raHours: 12.694, decDeg: -1.449, magnitude: 2.74 },
  { name: 'Auva', raHours: 12.927, decDeg: 3.397, magnitude: 3.38 },
  { name: 'Vindemiatrix', raHours: 13.036, decDeg: 10.959, magnitude: 2.83 },
  // 목동자리
  { name: 'Arcturus', raHours: 14.261, decDeg: 19.182, magnitude: -0.05 },
  { name: 'Nekkar', raHours: 15.032, decDeg: 40.39, magnitude: 3.49 },
  { name: 'Seginus', raHours: 14.535, decDeg: 38.308, magnitude: 3.03 },
  { name: 'Izar', raHours: 14.75, decDeg: 27.074, magnitude: 2.37 },
  { name: 'Muphrid', raHours: 13.911, decDeg: 18.398, magnitude: 2.68 },
  // 북쪽왕관자리
  { name: 'Alphecca', raHours: 15.578, decDeg: 26.715, magnitude: 2.22 },
  // 천칭자리
  { name: 'Zubenelgenubi', raHours: 14.848, decDeg: -16.042, magnitude: 2.75 },
  { name: 'Zubeneschamali', raHours: 15.283, decDeg: -9.383, magnitude: 2.61 },
  // 이리자리
  { name: 'Alpha Lupi', raHours: 14.699, decDeg: -47.388, magnitude: 2.3 },
  { name: 'Beta Lupi', raHours: 14.976, decDeg: -43.134, magnitude: 2.68 },
  // 남쪽삼각형자리
  { name: 'Atria', raHours: 16.811, decDeg: -69.028, magnitude: 1.91 },
  { name: 'Beta Trianguli Australis', raHours: 15.919, decDeg: -63.431, magnitude: 2.85 },
  { name: 'Gamma Trianguli Australis', raHours: 15.315, decDeg: -68.679, magnitude: 2.87 },
  // 전갈자리
  { name: 'Antares', raHours: 16.49, decDeg: -26.432, magnitude: 1.06 },
  { name: 'Acrab', raHours: 16.091, decDeg: -19.805, magnitude: 2.62 },
  { name: 'Dschubba', raHours: 16.006, decDeg: -22.622, magnitude: 2.29 },
  { name: 'Pi Scorpii', raHours: 15.981, decDeg: -26.114, magnitude: 2.89 },
  { name: 'Larawag', raHours: 16.836, decDeg: -34.293, magnitude: 2.29 },
  { name: 'Sargas', raHours: 17.622, decDeg: -42.998, magnitude: 1.87 },
  { name: 'Girtab', raHours: 17.708, decDeg: -39.03, magnitude: 2.41 },
  { name: 'Shaula', raHours: 17.56, decDeg: -37.104, magnitude: 1.63 },
  { name: 'Lesath', raHours: 17.513, decDeg: -37.296, magnitude: 2.69 },
  // 뱀주인자리
  { name: 'Rasalhague', raHours: 17.582, decDeg: 12.56, magnitude: 2.08 },
  { name: 'Sabik', raHours: 17.173, decDeg: -15.725, magnitude: 2.43 },
  // 거문고자리
  { name: 'Vega', raHours: 18.616, decDeg: 38.784, magnitude: 0.03 },
  { name: 'Sheliak', raHours: 18.835, decDeg: 33.363, magnitude: 3.45 },
  { name: 'Sulafat', raHours: 18.983, decDeg: 32.69, magnitude: 3.24 },
  // 궁수자리 (찻주전자)
  { name: 'Alnasl', raHours: 18.097, decDeg: -30.424, magnitude: 2.99 },
  { name: 'Kaus Media', raHours: 18.35, decDeg: -29.828, magnitude: 2.7 },
  { name: 'Kaus Australis', raHours: 18.403, decDeg: -34.385, magnitude: 1.85 },
  { name: 'Kaus Borealis', raHours: 18.466, decDeg: -25.422, magnitude: 2.81 },
  { name: 'Phi Sagittarii', raHours: 18.761, decDeg: -26.991, magnitude: 3.17 },
  { name: 'Nunki', raHours: 18.921, decDeg: -26.297, magnitude: 2.05 },
  { name: 'Tau Sagittarii', raHours: 19.116, decDeg: -27.67, magnitude: 3.32 },
  { name: 'Ascella', raHours: 19.044, decDeg: -29.88, magnitude: 2.6 },
  // 독수리자리
  { name: 'Altair', raHours: 19.846, decDeg: 8.868, magnitude: 0.77 },
  { name: 'Tarazed', raHours: 19.771, decDeg: 10.613, magnitude: 2.72 },
  { name: 'Zeta Aquilae', raHours: 19.09, decDeg: 13.863, magnitude: 2.99 },
  // 백조자리 (북십자)
  { name: 'Deneb', raHours: 20.69, decDeg: 45.28, magnitude: 1.25 },
  { name: 'Sadr', raHours: 20.37, decDeg: 40.257, magnitude: 2.23 },
  { name: 'Albireo', raHours: 19.512, decDeg: 27.96, magnitude: 3.05 },
  { name: 'Gienah Cygni', raHours: 20.77, decDeg: 33.97, magnitude: 2.48 },
  { name: 'Delta Cygni', raHours: 19.749, decDeg: 45.131, magnitude: 2.87 },
  // 공작자리
  { name: 'Peacock', raHours: 20.427, decDeg: -56.735, magnitude: 1.94 },
  // 두루미자리
  { name: 'Alnair', raHours: 22.137, decDeg: -46.961, magnitude: 1.74 },
  { name: 'Tiaki', raHours: 22.711, decDeg: -46.885, magnitude: 2.11 },
  // 남쪽물고기자리
  { name: 'Fomalhaut', raHours: 22.961, decDeg: -29.622, magnitude: 1.16 },
  // 봉황자리
  { name: 'Ankaa', raHours: 0.438, decDeg: -42.306, magnitude: 2.39 },
];

const nameIndex = new Map<string, number>();
BRIGHT_STARS.forEach((star, i) => {
  if (star.name) nameIndex.set(star.name, i);
});

function indexOfStar(name: string): number {
  const i = nameIndex.get(name);
  if (i === undefined) throw new Error(`별 카탈로그에 없는 이름: ${name}`);
  return i;
}

/** 이름을 순서대로 이어 선분 목록을 만든다. */
function chain(...names: string[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < names.length - 1; i += 1) {
    out.push([indexOfStar(names[i]), indexOfStar(names[i + 1])]);
  }
  return out;
}

/**
 * 별자리 연결선. BRIGHT_STARS 인덱스 쌍으로 표현한다.
 * 작은곰자리는 카탈로그에 3등성만 실려 있어 실제 국자 형태를 단순화한 선이다.
 */
export const CONSTELLATION_LINES: Array<[number, number]> = [
  // 큰곰자리 (북두칠성)
  ...chain('Dubhe', 'Merak', 'Phecda', 'Megrez', 'Dubhe'),
  ...chain('Megrez', 'Alioth', 'Mizar', 'Alkaid'),
  // 작은곰자리
  ...chain('Polaris', 'Kochab', 'Pherkad'),
  // 카시오페이아자리
  ...chain('Caph', 'Schedar', 'Gamma Cassiopeiae', 'Ruchbah', 'Segin'),
  // 페르세우스자리
  ...chain('Algol', 'Mirfak', 'Epsilon Persei', 'Zeta Persei'),
  // 안드로메다자리
  ...chain('Alpheratz', 'Delta Andromedae', 'Mirach', 'Almach'),
  // 페가수스자리 (가을의 대사각형)
  ...chain('Markab', 'Scheat', 'Alpheratz', 'Algenib', 'Markab'),
  ...chain('Markab', 'Enif'),
  // 양자리
  ...chain('Hamal', 'Sheratan'),
  // 고래자리
  ...chain('Menkar', 'Diphda'),
  // 황소자리
  ...chain('Alcyone', 'Aldebaran', 'Elnath'),
  ...chain('Aldebaran', 'Zeta Tauri'),
  // 마차부자리
  ...chain('Capella', 'Menkalinan', 'Mahasim', 'Elnath', 'Hassaleh', 'Capella'),
  // 오리온자리
  ...chain('Betelgeuse', 'Bellatrix', 'Mintaka', 'Alnilam', 'Alnitak', 'Betelgeuse'),
  ...chain('Mintaka', 'Rigel', 'Saiph', 'Alnitak'),
  // 토끼자리
  ...chain('Arneb', 'Nihal'),
  // 큰개자리
  ...chain('Mirzam', 'Sirius', 'Wezen', 'Adhara', 'Sirius'),
  ...chain('Wezen', 'Aludra'),
  // 작은개자리
  ...chain('Procyon', 'Gomeisa'),
  // 쌍둥이자리
  ...chain('Castor', 'Pollux'),
  ...chain('Castor', 'Mebsuta', 'Tejat'),
  ...chain('Pollux', 'Alhena'),
  // 용골자리·돛자리 (가짜 십자와 돛)
  ...chain('Canopus', 'Avior', 'Miaplacidus', 'Theta Carinae'),
  ...chain('Avior', 'Aspidiske', 'Kappa Velorum', 'Delta Velorum', 'Regor', 'Suhail'),
  ...chain('Aspidiske', 'Delta Velorum'),
  // 사자자리
  ...chain('Epsilon Leonis', 'Algieba', 'Regulus', 'Chertan', 'Denebola'),
  ...chain('Algieba', 'Zosma', 'Denebola'),
  ...chain('Zosma', 'Chertan'),
  // 남십자자리
  ...chain('Acrux', 'Gacrux'),
  ...chain('Mimosa', 'Imai'),
  // 켄타우루스자리
  ...chain('Rigil Kentaurus', 'Hadar', 'Epsilon Centauri', 'Gamma Centauri'),
  ...chain('Menkent', 'Eta Centauri'),
  // 까마귀자리
  ...chain('Gienah Corvi', 'Algorab', 'Kraz', 'Epsilon Corvi', 'Gienah Corvi'),
  // 처녀자리
  ...chain('Spica', 'Porrima', 'Auva', 'Vindemiatrix'),
  // 목동자리
  ...chain('Arcturus', 'Muphrid'),
  ...chain('Arcturus', 'Izar', 'Nekkar', 'Seginus', 'Arcturus'),
  // 천칭자리
  ...chain('Zubenelgenubi', 'Zubeneschamali'),
  // 이리자리
  ...chain('Alpha Lupi', 'Beta Lupi'),
  // 남쪽삼각형자리
  ...chain('Atria', 'Beta Trianguli Australis', 'Gamma Trianguli Australis', 'Atria'),
  // 전갈자리
  ...chain('Acrab', 'Dschubba', 'Pi Scorpii', 'Antares'),
  ...chain('Antares', 'Larawag', 'Sargas', 'Girtab', 'Shaula', 'Lesath'),
  // 뱀주인자리
  ...chain('Rasalhague', 'Sabik'),
  // 거문고자리
  ...chain('Vega', 'Sheliak', 'Sulafat', 'Vega'),
  // 궁수자리 (찻주전자)
  ...chain('Alnasl', 'Kaus Media', 'Kaus Borealis', 'Phi Sagittarii', 'Nunki', 'Tau Sagittarii'),
  ...chain('Tau Sagittarii', 'Ascella', 'Kaus Australis', 'Kaus Media'),
  ...chain('Phi Sagittarii', 'Ascella'),
  // 독수리자리
  ...chain('Tarazed', 'Altair'),
  ...chain('Altair', 'Zeta Aquilae'),
  // 백조자리 (북십자)
  ...chain('Deneb', 'Sadr', 'Albireo'),
  ...chain('Gienah Cygni', 'Sadr', 'Delta Cygni'),
  // 두루미자리
  ...chain('Alnair', 'Tiaki'),
];
