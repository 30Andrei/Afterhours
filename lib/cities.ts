import { distanceInKilometers, type MapCoordinate } from '@/lib/events'

export type CountyDefinition = {
  code: string
  name: string
  latitude: number
  longitude: number
  radiusKm: number
  cities: string[]
}

export const ROMANIAN_COUNTIES: CountyDefinition[] = [
  {
    code: 'AB',
    name: 'Alba',
    latitude: 46.0667,
    longitude: 23.5833,
    radiusKm: 35,
    cities: [
      'Alba Iulia',
      'Aiud',
      'Blaj',
      'Sebeș',
      'Abrud',
      'Baia de Arieș',
      'Câmpeni',
      'Cugir',
      'Ocna Mureș',
      'Teiuș',
      'Zlatna',
    ],
  },
  {
    code: 'AR',
    name: 'Arad',
    latitude: 46.1866,
    longitude: 21.3123,
    radiusKm: 35,
    cities: [
      'Arad',
      'Chișineu-Criș',
      'Curtici',
      'Ineu',
      'Lipova',
      'Nădlac',
      'Pâncota',
      'Pecica',
      'Sântana',
      'Sebiș',
    ],
  },
  {
    code: 'AG',
    name: 'Argeș',
    latitude: 44.8565,
    longitude: 24.8692,
    radiusKm: 35,
    cities: [
      'Pitești',
      'Câmpulung',
      'Curtea de Argeș',
      'Costești',
      'Mioveni',
      'Ștefănești',
      'Topoloveni',
    ],
  },
  {
    code: 'BC',
    name: 'Bacău',
    latitude: 46.567,
    longitude: 26.9146,
    radiusKm: 35,
    cities: [
      'Bacău',
      'Onești',
      'Moinești',
      'Buhuși',
      'Comănești',
      'Dărmănești',
      'Slănic-Moldova',
      'Târgu Ocna',
    ],
  },
  {
    code: 'BH',
    name: 'Bihor',
    latitude: 47.0465,
    longitude: 21.9189,
    radiusKm: 35,
    cities: [
      'Oradea',
      'Beiuș',
      'Marghita',
      'Salonta',
      'Aleșd',
      'Nucet',
      'Săcueni',
      'Ștei',
      'Valea lui Mihai',
      'Vașcău',
    ],
  },
  {
    code: 'BN',
    name: 'Bistrița-Năsăud',
    latitude: 47.1332,
    longitude: 24.5001,
    radiusKm: 35,
    cities: ['Bistrița', 'Beclean', 'Năsăud', 'Sângeorz-Băi'],
  },
  {
    code: 'BT',
    name: 'Botoșani',
    latitude: 47.7486,
    longitude: 26.6694,
    radiusKm: 35,
    cities: ['Botoșani', 'Dorohoi', 'Bucecea', 'Darabani', 'Flămânzi', 'Săveni', 'Ștefănești'],
  },
  {
    code: 'BR',
    name: 'Brăila',
    latitude: 45.2692,
    longitude: 27.9575,
    radiusKm: 30,
    cities: ['Brăila', 'Făurei', 'Ianca', 'Însurăței'],
  },
  {
    code: 'BV',
    name: 'Brașov',
    latitude: 45.6427,
    longitude: 25.5887,
    radiusKm: 35,
    cities: [
      'Brașov',
      'Codlea',
      'Făgăraș',
      'Săcele',
      'Ghimbav',
      'Predeal',
      'Râșnov',
      'Rupea',
      'Victoria',
      'Zărnești',
    ],
  },
  {
    code: 'B',
    name: 'București',
    latitude: 44.4268,
    longitude: 26.1025,
    radiusKm: 35,
    cities: ['București'],
  },
  {
    code: 'BZ',
    name: 'Buzău',
    latitude: 45.15,
    longitude: 26.8333,
    radiusKm: 35,
    cities: ['Buzău', 'Râmnicu Sărat', 'Nehoiu', 'Pătârlagele', 'Pogoanele'],
  },
  {
    code: 'CL',
    name: 'Călărași',
    latitude: 44.2051,
    longitude: 27.3333,
    radiusKm: 35,
    cities: ['Călărași', 'Oltenița', 'Budești', 'Fundulea', 'Lehliu-Gară'],
  },
  {
    code: 'CS',
    name: 'Caraș-Severin',
    latitude: 45.3008,
    longitude: 21.8892,
    radiusKm: 35,
    cities: [
      'Reșița',
      'Caransebeș',
      'Anina',
      'Băile Herculane',
      'Bocșa',
      'Moldova Nouă',
      'Oravița',
      'Oțelu Roșu',
    ],
  },
  {
    code: 'CJ',
    name: 'Cluj',
    latitude: 46.7712,
    longitude: 23.6236,
    radiusKm: 35,
    cities: ['Cluj-Napoca', 'Câmpia Turzii', 'Dej', 'Gherla', 'Turda', 'Huedin'],
  },
  {
    code: 'CT',
    name: 'Constanța',
    latitude: 44.1598,
    longitude: 28.6348,
    radiusKm: 35,
    cities: [
      'Constanța',
      'Mangalia',
      'Medgidia',
      'Băneasa',
      'Cernavodă',
      'Eforie',
      'Hârșova',
      'Murfatlar',
      'Năvodari',
      'Negru Vodă',
      'Ovidiu',
      'Techirghiol',
    ],
  },
  {
    code: 'CV',
    name: 'Covasna',
    latitude: 45.8667,
    longitude: 25.7833,
    radiusKm: 30,
    cities: ['Sfântu Gheorghe', 'Târgu Secuiesc', 'Baraolt', 'Covasna', 'Întorsura Buzăului'],
  },
  {
    code: 'DB',
    name: 'Dâmbovița',
    latitude: 44.9254,
    longitude: 25.4567,
    radiusKm: 30,
    cities: ['Târgoviște', 'Moreni', 'Fieni', 'Găești', 'Pucioasa', 'Răcari', 'Titu'],
  },
  {
    code: 'DJ',
    name: 'Dolj',
    latitude: 44.3302,
    longitude: 23.7949,
    radiusKm: 35,
    cities: ['Craiova', 'Băilești', 'Calafat', 'Bechet', 'Dăbuleni', 'Filiași', 'Segarcea'],
  },
  {
    code: 'GL',
    name: 'Galați',
    latitude: 45.4353,
    longitude: 28.008,
    radiusKm: 35,
    cities: ['Galați', 'Tecuci', 'Berești', 'Târgu Bujor'],
  },
  {
    code: 'GR',
    name: 'Giurgiu',
    latitude: 43.9037,
    longitude: 25.9699,
    radiusKm: 30,
    cities: ['Giurgiu', 'Bolintin-Vale', 'Mihăilești'],
  },
  {
    code: 'GJ',
    name: 'Gorj',
    latitude: 45.0378,
    longitude: 23.2747,
    radiusKm: 35,
    cities: [
      'Târgu Jiu',
      'Motru',
      'Bumbești-Jiu',
      'Novaci',
      'Rovinari',
      'Târgu Cărbunești',
      'Tismana',
      'Turceni',
      'Țicleni',
    ],
  },
  {
    code: 'HR',
    name: 'Harghita',
    latitude: 46.3611,
    longitude: 25.8039,
    radiusKm: 35,
    cities: [
      'Miercurea Ciuc',
      'Gheorgheni',
      'Odorheiu Secuiesc',
      'Toplița',
      'Băile Tușnad',
      'Bălan',
      'Borsec',
      'Cristuru Secuiesc',
      'Vlăhița',
    ],
  },
  {
    code: 'HD',
    name: 'Hunedoara',
    latitude: 45.8833,
    longitude: 22.9,
    radiusKm: 40,
    cities: [
      'Deva',
      'Brad',
      'Hunedoara',
      'Lupeni',
      'Orăștie',
      'Petroșani',
      'Vulcan',
      'Aninoasa',
      'Călan',
      'Geoagiu',
      'Hațeg',
      'Petrila',
      'Simeria',
      'Uricani',
    ],
  },
  {
    code: 'IL',
    name: 'Ialomița',
    latitude: 44.5639,
    longitude: 27.3667,
    radiusKm: 35,
    cities: ['Slobozia', 'Fetești', 'Urziceni', 'Amara', 'Căzănești', 'Fierbinți-Târg', 'Țăndărei'],
  },
  {
    code: 'IS',
    name: 'Iași',
    latitude: 47.1585,
    longitude: 27.6014,
    radiusKm: 35,
    cities: ['Iași', 'Pașcani', 'Hârlău', 'Podu Iloaiei', 'Târgu Frumos'],
  },
  {
    code: 'IF',
    name: 'Ilfov',
    latitude: 44.5357,
    longitude: 26.0772,
    radiusKm: 25,
    cities: [
      'Buftea',
      'Bragadiru',
      'Chitila',
      'Măgurele',
      'Otopeni',
      'Pantelimon',
      'Popești-Leordeni',
      'Voluntari',
    ],
  },
  {
    code: 'MM',
    name: 'Maramureș',
    latitude: 47.6567,
    longitude: 23.585,
    radiusKm: 40,
    cities: [
      'Baia Mare',
      'Sighetu Marmației',
      'Baia Sprie',
      'Borșa',
      'Cavnic',
      'Dragomirești',
      'Săliștea de Sus',
      'Seini',
      'Șomcuta Mare',
      'Târgu Lăpuș',
      'Tăuții-Măgherăuș',
      'Ulmeni',
      'Vișeu de Sus',
    ],
  },
  {
    code: 'MH',
    name: 'Mehedinți',
    latitude: 44.6369,
    longitude: 22.6597,
    radiusKm: 35,
    cities: ['Drobeta-Turnu Severin', 'Orșova', 'Baia de Aramă', 'Strehaia', 'Vânju Mare'],
  },
  {
    code: 'MS',
    name: 'Mureș',
    latitude: 46.5386,
    longitude: 24.5514,
    radiusKm: 35,
    cities: [
      'Târgu Mureș',
      'Reghin',
      'Sighișoara',
      'Târnăveni',
      'Iernut',
      'Luduș',
      'Miercurea Nirajului',
      'Sărmașu',
      'Sângeorgiu de Pădure',
      'Sovata',
      'Ungheni',
    ],
  },
  {
    code: 'NT',
    name: 'Neamț',
    latitude: 46.9275,
    longitude: 26.3708,
    radiusKm: 35,
    cities: ['Piatra Neamț', 'Roman', 'Bicaz', 'Roznov', 'Târgu Neamț'],
  },
  {
    code: 'OT',
    name: 'Olt',
    latitude: 44.4304,
    longitude: 24.3714,
    radiusKm: 35,
    cities: [
      'Slatina',
      'Caracal',
      'Balș',
      'Corabia',
      'Drăgănești-Olt',
      'Piatra-Olt',
      'Potcoava',
      'Scornicești',
    ],
  },
  {
    code: 'PH',
    name: 'Prahova',
    latitude: 44.9462,
    longitude: 26.0254,
    radiusKm: 35,
    cities: [
      'Ploiești',
      'Câmpina',
      'Azuga',
      'Băicoi',
      'Boldești-Scăeni',
      'Breaza',
      'Bușteni',
      'Comarnic',
      'Mizil',
      'Plopeni',
      'Sinaia',
      'Slănic',
      'Urlați',
      'Vălenii de Munte',
    ],
  },
  {
    code: 'SJ',
    name: 'Sălaj',
    latitude: 47.1833,
    longitude: 23.05,
    radiusKm: 30,
    cities: ['Zalău', 'Cehu Silvaniei', 'Jibou', 'Șimleu Silvaniei'],
  },
  {
    code: 'SM',
    name: 'Satu Mare',
    latitude: 47.7925,
    longitude: 22.8856,
    radiusKm: 35,
    cities: ['Satu Mare', 'Carei', 'Ardud', 'Livada', 'Negrești-Oaș', 'Tășnad'],
  },
  {
    code: 'SB',
    name: 'Sibiu',
    latitude: 45.7983,
    longitude: 24.1256,
    radiusKm: 35,
    cities: [
      'Sibiu',
      'Mediaș',
      'Agnita',
      'Avrig',
      'Cisnădie',
      'Copșa Mică',
      'Dumbrăveni',
      'Miercurea Sibiului',
      'Ocna Sibiului',
      'Săliște',
      'Tălmaciu',
    ],
  },
  {
    code: 'SV',
    name: 'Suceava',
    latitude: 47.6514,
    longitude: 26.2556,
    radiusKm: 40,
    cities: [
      'Suceava',
      'Câmpulung Moldovenesc',
      'Fălticeni',
      'Rădăuți',
      'Vatra Dornei',
      'Broșteni',
      'Cajvana',
      'Dolhasca',
      'Frasin',
      'Gura Humorului',
      'Liteni',
      'Milișăuți',
      'Salcea',
      'Siret',
      'Solca',
      'Vicovu de Sus',
    ],
  },
  {
    code: 'TR',
    name: 'Teleorman',
    latitude: 43.9711,
    longitude: 25.3311,
    radiusKm: 35,
    cities: ['Alexandria', 'Roșiori de Vede', 'Turnu Măgurele', 'Videle', 'Zimnicea'],
  },
  {
    code: 'TM',
    name: 'Timiș',
    latitude: 45.7489,
    longitude: 21.2087,
    radiusKm: 35,
    cities: [
      'Timișoara',
      'Lugoj',
      'Buziaș',
      'Ciacova',
      'Deta',
      'Făget',
      'Gătaia',
      'Jimbolia',
      'Recaș',
      'Sânnicolau Mare',
    ],
  },
  {
    code: 'TL',
    name: 'Tulcea',
    latitude: 45.1787,
    longitude: 28.8053,
    radiusKm: 35,
    cities: ['Tulcea', 'Babadag', 'Isaccea', 'Măcin', 'Sulina'],
  },
  {
    code: 'VL',
    name: 'Vâlcea',
    latitude: 45.0997,
    longitude: 24.3693,
    radiusKm: 35,
    cities: [
      'Râmnicu Vâlcea',
      'Drăgășani',
      'Băbeni',
      'Băile Govora',
      'Băile Olănești',
      'Bălcești',
      'Berbești',
      'Brezoi',
      'Călimănești',
      'Horezu',
      'Ocnele Mari',
    ],
  },
  {
    code: 'VS',
    name: 'Vaslui',
    latitude: 46.6407,
    longitude: 27.7276,
    radiusKm: 35,
    cities: ['Vaslui', 'Bârlad', 'Huși', 'Murgeni', 'Negrești'],
  },
  {
    code: 'VN',
    name: 'Vrancea',
    latitude: 45.6967,
    longitude: 27.1833,
    radiusKm: 35,
    cities: ['Focșani', 'Adjud', 'Mărășești', 'Odobești', 'Panciu'],
  },
]

const EXTRA_CITY_ALIASES: Record<string, string[]> = {
  bucuresti: ['bucharest'],
  constanta: ['mamaia'],
  'targu mures': ['tg mures'],
}

export function normalizeCityName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function findCountyByName(countyName: string): CountyDefinition | undefined {
  const normalized = normalizeCityName(countyName)
  return ROMANIAN_COUNTIES.find((county) => normalizeCityName(county.name) === normalized)
}

export function findCountyForCity(cityName: string): CountyDefinition | undefined {
  const normalized = normalizeCityName(cityName)
  return ROMANIAN_COUNTIES.find((county) => {
    if (normalizeCityName(county.name) === normalized) return true
    return county.cities.some((city) => {
      const normCity = normalizeCityName(city)
      if (normCity === normalized) return true
      return (EXTRA_CITY_ALIASES[normCity] ?? []).some((alias) => alias === normalized)
    })
  })
}

/**
 * Determines which Romanian city/area an event belongs to based on pin coordinates
 * (nearest county hub within its radius) or text fallback in venue/details.
 */
export function resolveEventCity(event: {
  latitude: number
  longitude: number
  venue_name?: string
  details?: string
}): string | null {
  const searchable = normalizeCityName(`${event.venue_name ?? ''} ${event.details ?? ''}`)

  if (searchable) {
    for (const county of ROMANIAN_COUNTIES) {
      for (const city of county.cities) {
        const normCity = normalizeCityName(city)
        const aliases = EXTRA_CITY_ALIASES[normCity] ?? []
        if ([normCity, ...aliases].some((term) => term && searchable.includes(term))) {
          return city
        }
      }
    }
  }

  let closestCounty: CountyDefinition | null = null
  let closestDistance = Number.POSITIVE_INFINITY

  for (const county of ROMANIAN_COUNTIES) {
    const distance = distanceInKilometers(
      { latitude: event.latitude, longitude: event.longitude },
      { latitude: county.latitude, longitude: county.longitude }
    )
    if (distance <= county.radiusKm && distance < closestDistance) {
      closestDistance = distance
      closestCounty = county
    }
  }

  return closestCounty ? closestCounty.cities[0] : null
}

/**
 * Checks if an event is located inside any of the business account's selected activity cities.
 */
export function eventMatchesSelectedCities(
  event: MapCoordinate & { venue_name?: string; details?: string },
  selectedCities: string[]
): boolean {
  if (selectedCities.length === 0) return false

  const resolvedCity = resolveEventCity(event)
  const searchable = normalizeCityName(`${event.venue_name ?? ''} ${event.details ?? ''}`)

  return selectedCities.some((selected) => {
    const normalizedSelected = normalizeCityName(selected)
    if (!normalizedSelected) return false

    if (resolvedCity && normalizeCityName(resolvedCity) === normalizedSelected) {
      return true
    }

    if (searchable && searchable.includes(normalizedSelected)) {
      return true
    }

    const county = findCountyForCity(selected)
    if (county) {
      const distance = distanceInKilometers(event, {
        latitude: county.latitude,
        longitude: county.longitude,
      })
      if (distance <= county.radiusKm) return true
    }

    return false
  })
}
