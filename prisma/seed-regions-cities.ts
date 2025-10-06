
// Script complet avec codes uniques pour éviter les conflits

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

interface CityData {
  code: string;
  name: string;
  is_major?: boolean;
  population?: number;
}

interface RegionData {
  code: string;
  name: string;
  is_capital?: boolean;
  is_urban?: boolean;
  population?: number;
  cities: CityData[];
}

interface CountryData {
  name: string;
  regions: RegionData[];
}

const countriesData: Record<string, CountryData> = {
  'SN': { // Sénégal
    name: 'Sénégal',
    regions: [
      {
        code: 'SN-DK',
        name: 'Dakar',
        is_capital: true,
        is_urban: true,
        population: 3800000,
        cities: [
          { code: 'DKR', name: 'Dakar', is_major: true, population: 1200000 },
          { code: 'PIK', name: 'Pikine', is_major: true, population: 1170000 },
          { code: 'GDW', name: 'Guédiawaye', is_major: true, population: 330000 },
          { code: 'RUF', name: 'Rufisque', population: 490000 },
          { code: 'BRG', name: 'Bargny', population: 70000 },
          { code: 'DIA', name: 'Diamniadio', population: 40000 },
          { code: 'SEB', name: 'Sébikhotane', population: 35000 }
        ]
      },
      {
        code: 'SN-TH',
        name: 'Thiès',
        is_urban: true,
        population: 1800000,
        cities: [
          { code: 'THS', name: 'Thiès', is_major: true, population: 320000 },
          { code: 'MBR', name: 'Mbour', is_major: true, population: 230000 },
          { code: 'TIV', name: 'Tivaouane', population: 55000 },
          { code: 'JOA', name: 'Joal-Fadiouth', population: 45000 },
          { code: 'POP', name: 'Popenguine', population: 25000 },
          { code: 'SLY', name: 'Saly', population: 35000 },
          { code: 'KHO', name: 'Khombole', population: 20000 }
        ]
      },
      {
        code: 'SN-DL',
        name: 'Diourbel',
        is_urban: false,
        population: 1500000,
        cities: [
          { code: 'DBL', name: 'Diourbel', is_major: true, population: 135000 },
          { code: 'TBA', name: 'Touba', is_major: true, population: 800000 },
          { code: 'MBK', name: 'Mbacké', population: 90000 },
          { code: 'BBK', name: 'Bambey', population: 30000 }
        ]
      },
      {
        code: 'SN-SL',
        name: 'Saint-Louis',
        is_urban: true,
        population: 1000000,
        cities: [
          { code: 'STL', name: 'Saint-Louis', is_major: true, population: 240000 },
          { code: 'ROS', name: 'Richard Toll', population: 75000 },
          { code: 'DGA', name: 'Dagana', population: 35000 },
          { code: 'POD', name: 'Podor', population: 20000 }
        ]
      },
      {
        code: 'SN-ZG',
        name: 'Ziguinchor',
        is_urban: true,
        population: 550000,
        cities: [
          { code: 'ZIG', name: 'Ziguinchor', is_major: true, population: 205000 },
          { code: 'BIG', name: 'Bignona', population: 35000 },
          { code: 'OUS', name: 'Oussouye', population: 15000 },
          { code: 'CAP', name: 'Cap Skirring', population: 8000 }
        ]
      },
      {
        code: 'SN-KL',
        name: 'Kolda',
        is_urban: false,
        population: 670000,
        cities: [
          { code: 'KDA', name: 'Kolda', is_major: true, population: 95000 },
          { code: 'VEL', name: 'Vélingara', population: 35000 },
          { code: 'MED', name: 'Médina Yoro Foulah', population: 15000 }
        ]
      },
      {
        code: 'SN-LG',
        name: 'Louga',
        is_urban: false,
        population: 880000,
        cities: [
          { code: 'LOU', name: 'Louga', is_major: true, population: 105000 },
          { code: 'KEB', name: 'Kébémer', population: 30000 },
          { code: 'LIN', name: 'Linguère', population: 25000 },
          { code: 'DAH', name: 'Dahra', population: 35000 }
        ]
      },
      {
        code: 'SN-FK',
        name: 'Fatick',
        is_urban: false,
        population: 760000,
        cities: [
          { code: 'FAT', name: 'Fatick', is_major: true, population: 35000 },
          { code: 'FOU', name: 'Foundiougne', population: 15000 },
          { code: 'GOS', name: 'Gossas', population: 20000 },
          { code: 'SOK', name: 'Sokone', population: 25000 }
        ]
      },
      {
        code: 'SN-KD',
        name: 'Kaolack',
        is_urban: true,
        population: 1100000,
        cities: [
          { code: 'KLK', name: 'Kaolack', is_major: true, population: 250000 },
          { code: 'NIO', name: 'Nioro du Rip', population: 30000 },
          { code: 'GUI', name: 'Guinguinéo', population: 25000 }
        ]
      },
      {
        code: 'SN-MT',
        name: 'Matam',
        is_urban: false,
        population: 560000,
        cities: [
          { code: 'MTM', name: 'Matam', is_major: true, population: 20000 },
          { code: 'OUR', name: 'Ourossogui', population: 25000 },
          { code: 'KAN', name: 'Kanel', population: 15000 }
        ]
      },
      {
        code: 'SN-TC',
        name: 'Tambacounda',
        is_urban: false,
        population: 680000,
        cities: [
          { code: 'TAM', name: 'Tambacounda', is_major: true, population: 95000 },
          { code: 'BAK', name: 'Bakel', population: 20000 },
          { code: 'GOU', name: 'Goudiry', population: 15000 },
          { code: 'KPT', name: 'Koumpentoum', population: 12000 }
        ]
      },
      {
        code: 'SN-KG',
        name: 'Kédougou',
        is_urban: false,
        population: 150000,
        cities: [
          { code: 'KED', name: 'Kédougou', is_major: true, population: 25000 },
          { code: 'SAL', name: 'Salémata', population: 5000 },
          { code: 'SAR', name: 'Saraya', population: 8000 }
        ]
      },
      {
        code: 'SN-SF',
        name: 'Sédhiou',
        is_urban: false,
        population: 450000,
        cities: [
          { code: 'SED', name: 'Sédhiou', is_major: true, population: 25000 },
          { code: 'BOU', name: 'Bounkiling', population: 15000 },
          { code: 'GDM', name: 'Goudomp', population: 10000 }
        ]
      },
      {
        code: 'SN-KF',
        name: 'Kaffrine',
        is_urban: false,
        population: 570000,
        cities: [
          { code: 'KAF', name: 'Kaffrine', is_major: true, population: 35000 },
          { code: 'BIR', name: 'Birkelane', population: 15000 },
          { code: 'KGH', name: 'Koungheul', population: 20000 },
          { code: 'MAL', name: 'Malem-Hodar', population: 12000 }
        ]
      }
    ]
  },

  'CI': { // Côte d'Ivoire
    name: "Côte d'Ivoire",
    regions: [
      {
        code: 'CI-AB',
        name: 'Abidjan',
        is_capital: true,
        is_urban: true,
        population: 5200000,
        cities: [
          { code: 'ABJ', name: 'Abidjan', is_major: true, population: 4700000 },
          { code: 'COC', name: 'Cocody', population: 450000 },
          { code: 'YOP', name: 'Yopougon', population: 1070000 },
          { code: 'ADJ', name: 'Adjamé', population: 370000 },
          { code: 'ATT', name: 'Attécoubé', population: 260000 },
          { code: 'PLT', name: 'Plateau', population: 7800 },
          { code: 'TRE', name: 'Treichville', population: 100000 },
          { code: 'MRC', name: 'Marcory', population: 250000 },
          { code: 'KMS', name: 'Koumassi', population: 430000 },
          { code: 'PBT', name: 'Port-Bouët', population: 340000 }
        ]
      },
      {
        code: 'CI-YM',
        name: 'Yamoussoukro',
        is_urban: true,
        population: 360000,
        cities: [
          { code: 'YAM', name: 'Yamoussoukro', is_major: true, population: 355000 }
        ]
      },
      {
        code: 'CI-BS',
        name: 'Bouaké',
        is_urban: true,
        population: 740000,
        cities: [
          { code: 'BKE', name: 'Bouaké', is_major: true, population: 680000 },
          { code: 'DJE', name: 'Djébonoua', population: 15000 },
          { code: 'BRO', name: 'Brobo', population: 8000 }
        ]
      },
      {
        code: 'CI-DA',
        name: 'Daloa',
        is_urban: true,
        population: 450000,
        cities: [
          { code: 'DAL', name: 'Daloa', is_major: true, population: 320000 },
          { code: 'ISS', name: 'Issia', population: 85000 },
          { code: 'VAV', name: 'Vavoua', population: 45000 }
        ]
      },
      {
        code: 'CI-SP',
        name: 'San-Pédro',
        is_urban: true,
        population: 320000,
        cities: [
          { code: 'SPE', name: 'San-Pédro', is_major: true, population: 260000 },
          { code: 'TAB', name: 'Tabou', population: 35000 },
          { code: 'SAS', name: 'Sassandra', population: 25000 }
        ]
      },
      {
        code: 'CI-KO',
        name: 'Korhogo',
        is_urban: true,
        population: 340000,
        cities: [
          { code: 'KOR', name: 'Korhogo', is_major: true, population: 285000 },
          { code: 'FER', name: 'Ferkessédougou', population: 85000 }
        ]
      },
      {
        code: 'CI-MN',
        name: 'Man',
        is_urban: false,
        population: 250000,
        cities: [
          { code: 'MAN', name: 'Man', is_major: true, population: 180000 },
          { code: 'DAN', name: 'Danané', population: 70000 }
        ]
      },
      {
        code: 'CI-GG',
        name: 'Gagnoa',
        is_urban: true,
        population: 280000,
        cities: [
          { code: 'GAG', name: 'Gagnoa', is_major: true, population: 215000 },
          { code: 'OUM', name: 'Oumé', population: 52000 }
        ]
      }
    ]
  },

  'ML': { // Mali
    name: 'Mali',
    regions: [
      {
        code: 'ML-BK',
        name: 'Bamako',
        is_capital: true,
        is_urban: true,
        population: 2700000,
        cities: [
          { code: 'BKO', name: 'Bamako', is_major: true, population: 2500000 },
          { code: 'KAT', name: 'Kati', population: 115000 }
        ]
      },
      {
        code: 'ML-KY',
        name: 'Kayes',
        is_urban: true,
        population: 2200000,
        cities: [
          { code: 'KAY', name: 'Kayes', is_major: true, population: 150000 },
          { code: 'KIT', name: 'Kita', population: 50000 },
          { code: 'BFL', name: 'Bafoulabé', population: 30000 },
          { code: 'KNB', name: 'Kéniéba', population: 25000 }
        ]
      },
      {
        code: 'ML-KK',
        name: 'Koulikoro',
        is_urban: false,
        population: 2400000,
        cities: [
          { code: 'KLR', name: 'Koulikoro', is_major: true, population: 60000 },
          { code: 'KLN', name: 'Kolokani', population: 35000 },
          { code: 'NAR', name: 'Nara', population: 20000 }
        ]
      },
      {
        code: 'ML-SK',
        name: 'Sikasso',
        is_urban: true,
        population: 3200000,
        cities: [
          { code: 'SIK', name: 'Sikasso', is_major: true, population: 260000 },
          { code: 'KTL', name: 'Koutiala', population: 150000 },
          { code: 'BGN', name: 'Bougouni', population: 70000 }
        ]
      },
      {
        code: 'ML-SG',
        name: 'Ségou',
        is_urban: true,
        population: 2900000,
        cities: [
          { code: 'SEG', name: 'Ségou', is_major: true, population: 155000 },
          { code: 'NON', name: 'Niono', population: 60000 },
          { code: 'MKL', name: 'Markala', population: 45000 },
          { code: 'SAN', name: 'San', population: 75000 }
        ]
      },
      {
        code: 'ML-MP',
        name: 'Mopti',
        is_urban: true,
        population: 2200000,
        cities: [
          { code: 'MOP', name: 'Mopti', is_major: true, population: 125000 },
          { code: 'DJN', name: 'Djenné', population: 25000 },
          { code: 'BDG', name: 'Bandiagara', population: 30000 }
        ]
      },
      {
        code: 'ML-TB',
        name: 'Tombouctou',
        is_urban: false,
        population: 680000,
        cities: [
          { code: 'TOM', name: 'Tombouctou', is_major: true, population: 55000 },
          { code: 'GDM', name: 'Goundam', population: 20000 }
        ]
      },
      {
        code: 'ML-GO',
        name: 'Gao',
        is_urban: true,
        population: 725000,
        cities: [
          { code: 'GAO', name: 'Gao', is_major: true, population: 90000 },
          { code: 'ANS', name: 'Ansongo', population: 15000 }
        ]
      },
      {
        code: 'ML-KD',
        name: 'Kidal',
        is_urban: false,
        population: 90000,
        cities: [
          { code: 'KID', name: 'Kidal', is_major: true, population: 30000 }
        ]
      }
    ]
  },

  'BF': { // Burkina Faso
    name: 'Burkina Faso',
    regions: [
      {
        code: 'BF-CE',
        name: 'Centre',
        is_capital: true,
        is_urban: true,
        population: 2800000,
        cities: [
          { code: 'OUA', name: 'Ouagadougou', is_major: true, population: 2500000 },
          { code: 'ZIN', name: 'Ziniaré', population: 35000 },
          { code: 'KMB', name: 'Kombissiri', population: 20000 }
        ]
      },
      {
        code: 'BF-HB',
        name: 'Hauts-Bassins',
        is_urban: true,
        population: 2100000,
        cities: [
          { code: 'BOB', name: 'Bobo-Dioulasso', is_major: true, population: 700000 },
          { code: 'BAN', name: 'Banfora', population: 120000 },
          { code: 'ODA', name: 'Orodara', population: 35000 }
        ]
      },
      {
        code: 'BF-BM',
        name: 'Boucle du Mouhoun',
        is_urban: false,
        population: 1900000,
        cities: [
          { code: 'DED', name: 'Dédougou', is_major: true, population: 65000 },
          { code: 'BRM', name: 'Boromo', population: 20000 },
          { code: 'NNA', name: 'Nouna', population: 30000 }
        ]
      },
      {
        code: 'BF-ES',
        name: 'Centre-Est',
        is_urban: false,
        population: 1500000,
        cities: [
          { code: 'TEN', name: 'Tenkodogo', is_major: true, population: 60000 },
          { code: 'KPL', name: 'Koupéla', population: 35000 },
          { code: 'PYG', name: 'Pouytenga', population: 25000 }
        ]
      },
      {
        code: 'BF-CN',
        name: 'Centre-Nord',
        is_urban: false,
        population: 1600000,
        cities: [
          { code: 'KAY', name: 'Kaya', is_major: true, population: 95000 },
          { code: 'KON', name: 'Kongoussi', population: 30000 }
        ]
      },
      {
        code: 'BF-EST',
        name: 'Est',
        is_urban: false,
        population: 1500000,
        cities: [
          { code: 'FAD', name: 'Fada N\'Gourma', is_major: true, population: 85000 },
          { code: 'DPG', name: 'Diapaga', population: 15000 },
          { code: 'GAY', name: 'Gayéri', population: 20000 }
        ]
      },
      {
        code: 'BF-NO',
        name: 'Nord',
        is_urban: false,
        population: 1400000,
        cities: [
          { code: 'OHG', name: 'Ouahigouya', is_major: true, population: 95000 },
          { code: 'YAK', name: 'Yako', population: 25000 },
          { code: 'TIT', name: 'Titao', population: 15000 }
        ]
      },
      {
        code: 'BF-SH',
        name: 'Sahel',
        is_urban: false,
        population: 1200000,
        cities: [
          { code: 'DOR', name: 'Dori', is_major: true, population: 50000 },
          { code: 'GRM', name: 'Gorom-Gorom', population: 15000 },
          { code: 'DJB', name: 'Djibo', population: 30000 }
        ]
      }
    ]
  },

  'BJ': { // Bénin
    name: 'Bénin',
    regions: [
      {
        code: 'BJ-LT',
        name: 'Littoral',
        is_capital: true,
        is_urban: true,
        population: 680000,
        cities: [
          { code: 'COT', name: 'Cotonou', is_major: true, population: 680000 }
        ]
      },
      {
        code: 'BJ-AT',
        name: 'Atlantique',
        is_urban: true,
        population: 1400000,
        cities: [
          { code: 'ABO', name: 'Abomey-Calavi', is_major: true, population: 655000 },
          { code: 'OUI', name: 'Ouidah', population: 160000 },
          { code: 'ALL', name: 'Allada', population: 125000 }
        ]
      },
      {
        code: 'BJ-OU',
        name: 'Ouémé',
        is_urban: true,
        population: 1100000,
        cities: [
          { code: 'PNO', name: 'Porto-Novo', is_major: true, population: 265000 },
          { code: 'AKP', name: 'Akpro-Missérété', population: 180000 },
          { code: 'ADJ', name: 'Adjarra', population: 125000 }
        ]
      },
      {
        code: 'BJ-MO',
        name: 'Mono',
        is_urban: false,
        population: 495000,
        cities: [
          { code: 'LOK', name: 'Lokossa', is_major: true, population: 110000 },
          { code: 'COM', name: 'Comé', population: 35000 }
        ]
      },
      {
        code: 'BJ-CO',
        name: 'Couffo',
        is_urban: false,
        population: 740000,
        cities: [
          { code: 'ABO', name: 'Aplahoué', is_major: true, population: 120000 },
          { code: 'DOG', name: 'Dogbo', population: 95000 }
        ]
      },
      {
        code: 'BJ-ZO',
        name: 'Zou',
        is_urban: false,
        population: 850000,
        cities: [
          { code: 'ABM', name: 'Abomey', is_major: true, population: 90000 },
          { code: 'BOH', name: 'Bohicon', is_major: true, population: 170000 },
          { code: 'COV', name: 'Covè', population: 45000 }
        ]
      },
      {
        code: 'BJ-CO',
        name: 'Collines',
        is_urban: false,
        population: 710000,
        cities: [
          { code: 'SAV', name: 'Savalou', is_major: true, population: 145000 },
          { code: 'DAL', name: 'Dassa-Zoumé', population: 95000 }
        ]
      },
      {
        code: 'BJ-BO',
        name: 'Borgou',
        is_urban: true,
        population: 1200000,
        cities: [
          { code: 'PAR', name: 'Parakou', is_major: true, population: 255000 },
          { code: 'NDA', name: 'Nikki', population: 125000 },
          { code: 'TCH', name: 'Tchaourou', population: 105000 }
        ]
      },
      {
        code: 'BJ-AL',
        name: 'Alibori',
        is_urban: false,
        population: 868000,
        cities: [
          { code: 'KAN', name: 'Kandi', is_major: true, population: 110000 },
          { code: 'MAL', name: 'Malanville', population: 125000 },
          { code: 'BAK', name: 'Banikoara', population: 245000 }
        ]
      },
      {
        code: 'BJ-DO',
        name: 'Donga',
        is_urban: false,
        population: 543000,
        cities: [
          { code: 'DJO', name: 'Djougou', is_major: true, population: 270000 },
          { code: 'BAS', name: 'Bassila', population: 130000 }
        ]
      },
      {
        code: 'BJ-AT',
        name: 'Atacora',
        is_urban: false,
        population: 770000,
        cities: [
          { code: 'NAT', name: 'Natitingou', is_major: true, population: 110000 },
          { code: 'TAN', name: 'Tanguiéta', population: 75000 },
          { code: 'BOU', name: 'Boukoumbé', population: 85000 }
        ]
      },
      {
        code: 'BJ-PL',
        name: 'Plateau',
        is_urban: false,
        population: 625000,
        cities: [
          { code: 'SAK', name: 'Sakété', is_major: true, population: 115000 },
          { code: 'POB', name: 'Pobè', population: 95000 },
          { code: 'KET', name: 'Kétou', population: 160000 }
        ]
      }
    ]
  },

  'GN': { // Guinée
    name: 'Guinée',
    regions: [
      {
        code: 'GN-CK',
        name: 'Conakry',
        is_capital: true,
        is_urban: true,
        population: 2100000,
        cities: [
          { code: 'CKY', name: 'Conakry', is_major: true, population: 1900000 },
          { code: 'MTO', name: 'Matoto', population: 670000 }, // ✅ CORRIGÉ: MAT → MTO
          { code: 'RTM', name: 'Ratoma', population: 650000 },
          { code: 'DIX', name: 'Dixinn', population: 140000 },
          { code: 'MTM', name: 'Matam', population: 150000 }, // ✅ Code unique
          { code: 'KLM', name: 'Kaloum', population: 63000 }
        ]
      },
      {
        code: 'GN-KD',
        name: 'Kindia',
        is_urban: true,
        population: 1700000,
        cities: [
          { code: 'KIN', name: 'Kindia', is_major: true, population: 200000 },
          { code: 'COY', name: 'Coyah', population: 85000 },
          { code: 'DUB', name: 'Dubréka', population: 50000 },
          { code: 'FOR', name: 'Forécariah', population: 35000 }
        ]
      },
      {
        code: 'GN-LB',
        name: 'Labé',
        is_urban: false,
        population: 1000000,
        cities: [
          { code: 'LAB', name: 'Labé', is_major: true, population: 125000 },
          { code: 'PIT', name: 'Pita', population: 25000 },
          { code: 'MLI', name: 'Mali', population: 20000 }
        ]
      },
      {
        code: 'GN-MM',
        name: 'Mamou',
        is_urban: false,
        population: 750000,
        cities: [
          { code: 'MAM', name: 'Mamou', is_major: true, population: 80000 },
          { code: 'DLB', name: 'Dalaba', population: 15000 }
        ]
      },
      {
        code: 'GN-KK',
        name: 'Kankan',
        is_urban: true,
        population: 2000000,
        cities: [
          { code: 'KNK', name: 'Kankan', is_major: true, population: 240000 },
          { code: 'SIG', name: 'Siguiri', population: 85000 },
          { code: 'KER', name: 'Kérouané', population: 25000 },
          { code: 'KRS', name: 'Kouroussa', population: 30000 }
        ]
      },
      {
        code: 'GN-NZ',
        name: 'Nzérékoré',
        is_urban: true,
        population: 1700000,
        cities: [
          { code: 'NZE', name: 'Nzérékoré', is_major: true, population: 250000 },
          { code: 'GCK', name: 'Guéckédou', population: 65000 },
          { code: 'MAC', name: 'Macenta', population: 50000 },
          { code: 'YOM', name: 'Yomou', population: 20000 },
          { code: 'BEY', name: 'Beyla', population: 25000 }
        ]
      },
      {
        code: 'GN-FR',
        name: 'Faranah',
        is_urban: false,
        population: 950000,
        cities: [
          { code: 'FAR', name: 'Faranah', is_major: true, population: 95000 },
          { code: 'KIS', name: 'Kissidougou', population: 130000 },
          { code: 'DAB', name: 'Dabola', population: 40000 }
        ]
      },
      {
        code: 'GN-BK',
        name: 'Boké',
        is_urban: true,
        population: 1200000,
        cities: [
          { code: 'BOK', name: 'Boké', is_major: true, population: 125000 },
          { code: 'FRI', name: 'Fria', population: 85000 },
          { code: 'GAL', name: 'Gaoual', population: 15000 },
          { code: 'KDR', name: 'Koundara', population: 20000 }
        ]
      }
    ]
  },

  'TG': { // Togo
    name: 'Togo',
    regions: [
      {
        code: 'TG-MA',
        name: 'Maritime',
        is_capital: true,
        is_urban: true,
        population: 2600000,
        cities: [
          { code: 'LOM', name: 'Lomé', is_major: true, population: 1800000 },
          { code: 'ANE', name: 'Aného', population: 50000 },
          { code: 'TSE', name: 'Tsévié', population: 65000 },
          { code: 'TBG', name: 'Tabligbo', population: 25000 },
          { code: 'VOG', name: 'Vogan', population: 20000 }
        ]
      },
      {
        code: 'TG-PL',
        name: 'Plateaux',
        is_urban: false,
        population: 1400000,
        cities: [
          { code: 'ATK', name: 'Atakpamé', is_major: true, population: 85000 },
          { code: 'KPA', name: 'Kpalimé', population: 110000 },
          { code: 'BDO', name: 'Badou', population: 25000 },
          { code: 'NOT', name: 'Notsé', population: 35000 }
        ]
      },
      {
        code: 'TG-CE',
        name: 'Centrale',
        is_urban: false,
        population: 700000,
        cities: [
          { code: 'SKD', name: 'Sokodé', is_major: true, population: 125000 },
          { code: 'TCH', name: 'Tchamba', population: 30000 },
          { code: 'STB', name: 'Sotouboua', population: 25000 }
        ]
      },
      {
        code: 'TG-KA',
        name: 'Kara',
        is_urban: true,
        population: 900000,
        cities: [
          { code: 'KAR', name: 'Kara', is_major: true, population: 110000 },
          { code: 'BSR', name: 'Bassar', population: 65000 },
          { code: 'BLT', name: 'Blitta', population: 30000 },
          { code: 'NMT', name: 'Niamtougou', population: 25000 }
        ]
      },
      {
        code: 'TG-SV',
        name: 'Savanes',
        is_urban: false,
        population: 900000,
        cities: [
          { code: 'DAP', name: 'Dapaong', is_major: true, population: 70000 },
          { code: 'MNG', name: 'Mango', population: 45000 },
          { code: 'CNK', name: 'Cinkassé', population: 15000 },
          { code: 'KTE', name: 'Kantè', population: 20000 }
        ]
      }
    ]
  }
};

async function seedRegionsAndCities() {
  console.log('🌍 Début du seeding des régions et villes...');

  try {
    for (const [countryCode, countryData] of Object.entries(countriesData)) {
      console.log(`\n📍 Traitement de ${countryData.name} (${countryCode})...`);

      const country = await prisma.country.findFirst({
        where: { short_name: countryCode }  // ✅ Cherche dans les codes ISO
      });

      if (!country) {
        console.warn(`⚠️ Pays ${countryCode} non trouvé dans la base de données`);
        continue;
      }

      let regionsCreated = 0;
      let citiesCreated = 0;

      for (const regionData of countryData.regions) {
        const region = await prisma.region.upsert({
          where: {
            country_id_code: {
              country_id: country.id,
              code: regionData.code
            }
          },
          update: {
            name: regionData.name,
            is_capital: regionData.is_capital || false,
            is_urban: regionData.is_urban !== undefined ? regionData.is_urban : true,
            population: regionData.population || null
          },
          create: {
            code: regionData.code,
            name: regionData.name,
            country_id: country.id,
            is_capital: regionData.is_capital || false,
            is_urban: regionData.is_urban !== undefined ? regionData.is_urban : true,
            population: regionData.population || null
          }
        });

        regionsCreated++;

        for (const cityData of regionData.cities) {
          await prisma.city.upsert({
            where: {
              region_id_code: {
                region_id: region.id,
                code: cityData.code
              }
            },
            update: {
              name: cityData.name,
              is_major: cityData.is_major || false,
              population: cityData.population || null
            },
            create: {
              code: cityData.code,
              name: cityData.name,
              region_id: region.id,
              is_major: cityData.is_major || false,
              population: cityData.population || null
            }
          });

          citiesCreated++;
        }
      }

      console.log(`✅ ${countryData.name}: ${regionsCreated} régions et ${citiesCreated} villes créées/mises à jour`);
    }

    const totalCountries = await prisma.country.count();
    const totalRegions = await prisma.region.count();
    const totalCities = await prisma.city.count();

    console.log('\n📊 Statistiques finales:');
    console.log(`- Pays: ${totalCountries}`);
    console.log(`- Régions: ${totalRegions}`);
    console.log(`- Villes: ${totalCities}`);

  } catch (error) {
    console.error('❌ Erreur lors du seeding:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

seedRegionsAndCities()
  .then(() => {
    console.log('✅ Seeding terminé avec succès!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('❌ Erreur fatale:', error);
    process.exit(1);
  });

export default seedRegionsAndCities;