export type AssetCategoryNode = {
  code: string;
  label: string;
  children?: AssetCategoryNode[];
};

export type AssetCategoryChoice = {
  value: string;
  label: string;
  familyCode: string;
  groupCode: string;
};

export const FIXED_ASSET_CATEGORY_TREE: AssetCategoryNode[] = [
  {
    code: "22",
    label: "Terrains",
    children: [
      { code: "221", label: "Terrains agricoles et forestiers", children: [
        { code: "2211", label: "Terrains d’exploitation agricole" },
        { code: "2212", label: "Terrains d’exploitation forestière" },
        { code: "2218", label: "Autres terrains agricoles et forestiers" },
      ] },
      { code: "222", label: "Terrains nus", children: [
        { code: "2221", label: "Terrains à bâtir" },
        { code: "2228", label: "Autres terrains nus" },
      ] },
      { code: "223", label: "Terrains bâtis", children: [
        { code: "2231", label: "Terrains de bâtiments industriels et agricoles" },
        { code: "2232", label: "Terrains de bâtiments administratifs et commerciaux" },
        { code: "2234", label: "Terrains d’autres opérations professionnelles" },
        { code: "2235", label: "Terrains d’opérations non professionnelles" },
        { code: "2238", label: "Autres terrains bâtis" },
      ] },
      { code: "224", label: "Travaux de mise en valeur des terrains", children: [
        { code: "2241", label: "Plantations d’arbres et d’arbustes" },
        { code: "2248", label: "Autres travaux de mise en valeur" },
      ] },
      { code: "225", label: "Terrains de gisement", children: [
        { code: "2251", label: "Carrières" },
      ] },
      { code: "226", label: "Terrains aménagés", children: [
        { code: "2261", label: "Parkings" },
      ] },
      { code: "227", label: "Terrains mis en concession" },
      { code: "228", label: "Autres terrains", children: [
        { code: "2281", label: "Terrains des immeubles de rapport" },
        { code: "2285", label: "Terrains des logements du personnel" },
        { code: "2288", label: "Autres terrains" },
      ] },
      { code: "229", label: "Aménagements de terrains en cours", children: [
        { code: "2291", label: "Terrains agricoles et forestiers en cours" },
        { code: "2292", label: "Terrains nus en cours" },
        { code: "2295", label: "Terrains de gisement en cours" },
        { code: "2298", label: "Autres terrains en cours" },
      ] },
    ],
  },
  {
    code: "23",
    label: "Bâtiments",
    children: [
      { code: "231", label: "Bâtiments sur sol propre", children: [
        { code: "2311", label: "Bâtiments industriels" },
        { code: "2312", label: "Bâtiments agricoles" },
        { code: "2313", label: "Bâtiments administratifs et commerciaux" },
        { code: "2314", label: "Bâtiments affectés au logement du personnel" },
        { code: "2315", label: "Immeubles de rapport" },
      ] },
      { code: "232", label: "Bâtiments sur sol d’autrui", children: [
        { code: "2321", label: "Bâtiments industriels" },
        { code: "2322", label: "Bâtiments agricoles" },
        { code: "2323", label: "Bâtiments administratifs et commerciaux" },
        { code: "2324", label: "Bâtiments affectés au logement du personnel" },
        { code: "2325", label: "Immeubles de rapport" },
      ] },
      { code: "233", label: "Ouvrages d’infrastructure", children: [
        { code: "2331", label: "Voies de terre" },
        { code: "2332", label: "Voies de fer" },
        { code: "2333", label: "Voies d’eau" },
        { code: "2334", label: "Barrages et digues" },
        { code: "2335", label: "Pistes d’aérodrome" },
        { code: "2338", label: "Autres ouvrages d’infrastructure" },
      ] },
      { code: "234", label: "Installations techniques", children: [
        { code: "2341", label: "Installations complexes sur sol propre" },
        { code: "2342", label: "Installations complexes sur sol d’autrui" },
        { code: "2343", label: "Installations spécifiques sur sol propre" },
        { code: "2344", label: "Installations spécifiques sur sol d’autrui" },
      ] },
      { code: "235", label: "Aménagements de bureaux", children: [
        { code: "2351", label: "Installations générales" },
        { code: "2358", label: "Autres aménagements de bureaux" },
      ] },
      { code: "237", label: "Bâtiments industriels, agricoles et commerciaux mis en concession" },
      { code: "238", label: "Autres installations et agencements" },
      { code: "239", label: "Bâtiments et installations en cours" },
    ],
  },
  {
    code: "24",
    label: "Matériel",
    children: [
      { code: "241", label: "Matériel et outillage industriel et commercial", children: [
        { code: "2411", label: "Matériel industriel" },
        { code: "2412", label: "Outillage industriel" },
        { code: "2413", label: "Matériel commercial" },
        { code: "2414", label: "Outillage commercial" },
      ] },
      { code: "242", label: "Matériel et outillage agricole", children: [
        { code: "2421", label: "Matériel agricole" },
        { code: "2422", label: "Outillage agricole" },
      ] },
      { code: "243", label: "Matériel d’emballage récupérable et identifiable" },
      { code: "244", label: "Matériel et mobilier", children: [
        { code: "2441", label: "Matériel de bureau" },
        { code: "2442", label: "Matériel informatique" },
        { code: "2443", label: "Matériel bureautique" },
        { code: "2444", label: "Mobilier de bureau" },
        { code: "2446", label: "Matériel et mobilier des immeubles de rapport" },
        { code: "2447", label: "Matériel et mobilier des logements du personnel" },
      ] },
      { code: "245", label: "Matériel de transport", children: [
        { code: "2451", label: "Matériel automobile" },
        { code: "2452", label: "Matériel ferroviaire" },
        { code: "2453", label: "Matériel fluvial et lagunaire" },
        { code: "2454", label: "Matériel naval" },
        { code: "2455", label: "Matériel aérien" },
        { code: "2456", label: "Matériel hippomobile" },
        { code: "2458", label: "Autres matériels de transport" },
      ] },
      { code: "246", label: "Immobilisations animales et agricoles", children: [
        { code: "2461", label: "Cheptel, animaux de trait" },
        { code: "2462", label: "Cheptel, animaux reproducteurs" },
        { code: "2463", label: "Animaux de garde" },
        { code: "2465", label: "Plantations agricoles" },
        { code: "2468", label: "Autres immobilisations animales et agricoles" },
      ] },
      { code: "247", label: "Agencements et aménagements du matériel" },
      { code: "248", label: "Autres matériels", children: [
        { code: "2481", label: "Collections et œuvres d’art" },
      ] },
      { code: "249", label: "Matériel en cours", children: [
        { code: "2491", label: "Matériel et outillage industriel et commercial" },
        { code: "2492", label: "Matériel et outillage agricole" },
        { code: "2493", label: "Matériel d’emballage récupérable et identifiable" },
        { code: "2494", label: "Matériel et mobilier de bureau" },
        { code: "2495", label: "Matériel de transport" },
        { code: "2496", label: "Immobilisations animales et agricoles" },
        { code: "2497", label: "Agencements et aménagements du matériel" },
        { code: "2498", label: "Autres matériels en cours" },
      ] },
    ],
  },
];

export function formatAssetCategory(node: AssetCategoryNode) {
  return `${node.code} — ${node.label}`;
}


const MATERIAL_TYPES: Record<string, readonly string[]> = {
  "2211": [
    "Terrains de cultures",
    "Terrains de pépinières",
    "Terrains de plantation"
  ],
  "2212": [
    "Terrains forestiers",
    "Terrains de reboisement"
  ],
  "2221": [
    "Parcelles constructibles",
    "Terrains pour entrepôts ou ateliers"
  ],
  "2228": [
    "Parcelles non bâties",
    "Réserves foncières"
  ],
  "2231": [
    "Terrains d’usines",
    "Terrains de hangars agricoles"
  ],
  "2232": [
    "Terrains de bureaux",
    "Terrains de magasins ou entrepôts"
  ],
  "2234": [
    "Terrains affectés à des équipements collectifs"
  ],
  "2235": [
    "Terrains non affectés à l’exploitation"
  ],
  "2238": [
    "Autres parcelles bâties"
  ],
  "2241": [
    "Arbres d’aménagement de terrain"
  ],
  "2248": [
    "Drainage de terrains",
    "Terrassement et nivellement de terrains"
  ],
  "2251": [
    "Carrières de pierre",
    "Carrières de sable ou de gravier"
  ],
  "2261": [
    "Parkings aménagés",
    "Aires de stationnement"
  ],
  "227": [
    "Parcelles détenues en concession"
  ],
  "2281": [
    "Terrains d’immeubles destinés à la location"
  ],
  "2285": [
    "Terrains des logements de fonction"
  ],
  "2288": [
    "Autres réserves foncières"
  ],
  "2291": [
    "Aménagement agricole en chantier"
  ],
  "2292": [
    "Terrassement de terrain nu en cours"
  ],
  "2298": [
    "Autres travaux de terrain en cours"
  ],
  "2311": [
    "Ateliers et usines sur sol propre",
    "Hangars et bâtiments de production"
  ],
  "2312": [
    "Bâtiments d’élevage sur sol propre",
    "Granges et hangars agricoles"
  ],
  "2313": [
    "Immeubles de bureaux sur sol propre",
    "Magasins et entrepôts commerciaux"
  ],
  "2314": [
    "Logements de fonction sur sol propre"
  ],
  "2315": [
    "Immeubles de rapport sur sol propre"
  ],
  "2321": [
    "Ateliers et usines sur sol d’autrui"
  ],
  "2322": [
    "Hangars agricoles sur sol d’autrui"
  ],
  "2323": [
    "Bureaux et commerces sur sol d’autrui"
  ],
  "2324": [
    "Logements de fonction sur sol d’autrui"
  ],
  "2325": [
    "Immeubles de rapport sur sol d’autrui"
  ],
  "2331": [
    "Routes et pistes d’accès"
  ],
  "2332": [
    "Voies ferroviaires"
  ],
  "2333": [
    "Canaux et voies navigables"
  ],
  "2334": [
    "Digues et retenues d’eau"
  ],
  "2335": [
    "Pistes d’aérodrome aménagées"
  ],
  "2338": [
    "Ponts et passerelles"
  ],
  "2341": [
    "Installations techniques intégrées sur sol propre"
  ],
  "2342": [
    "Installations techniques intégrées sur sol d’autrui"
  ],
  "2343": [
    "Réseaux techniques dédiés sur sol propre"
  ],
  "2344": [
    "Réseaux techniques dédiés sur sol d’autrui"
  ],
  "2351": [
    "Réseaux électriques de bureau",
    "Installations fixes de plomberie",
    "Climatisation intégrée"
  ],
  "2358": [
    "Cloisons fixes",
    "Faux plafonds et revêtements",
    "Câblage fixe des bureaux"
  ],
  "237": [
    "Bâtiments d’exploitation en concession"
  ],
  "238": [
    "Agencements fixes de locaux",
    "Installations fixes de cuisine",
    "Aménagements sanitaires fixes"
  ],
  "239": [
    "Bâtiments en construction",
    "Installations techniques en chantier"
  ],
  "2411": [
    "Machines de production",
    "Groupes électrogènes",
    "Compresseurs industriels",
    "Pompes industrielles",
    "Engins de chantier",
    "Chariots élévateurs",
    "Compresseurs et pompes d’atelier",
    "Presses et machines d’usinage",
    "Groupes de froid industriel"
  ],
  "2412": [
    "Outillage électrique",
    "Outillage manuel",
    "Appareils de mesure",
    "Postes à souder",
    "Perceuses et meuleuses d’atelier",
    "Établis techniques",
    "Appareils de contrôle et de mesure"
  ],
  "2413": [
    "Caisses et terminaux de vente",
    "Vitrines réfrigérées",
    "Balances commerciales",
    "Rayonnages commerciaux",
    "Comptoirs de vente",
    "Systèmes de pesage pour commerce"
  ],
  "2414": [
    "Outils de manutention",
    "Outillage de point de vente",
    "Chariots de manutention commerciale",
    "Transpalettes commerciaux"
  ],
  "2421": [
    "Tracteurs agricoles",
    "Moissonneuses",
    "Matériel d’irrigation",
    "Motoculteurs",
    "Équipements de traite",
    "Matériel de récolte"
  ],
  "2422": [
    "Charrues",
    "Semoirs",
    "Pulvérisateurs",
    "Herses agricoles",
    "Outils de taille agricole"
  ],
  "243": [
    "Palettes réutilisables identifiables",
    "Bacs et caisses consignés",
    "Conteneurs récupérables identifiables"
  ],
  "2441": [
    "Calculatrices",
    "Destructeurs de documents",
    "Relieuses et plastifieuses",
    "Téléphones fixes et standards",
    "Machines à affranchir",
    "Perforateurs et agrafeuses de bureau",
    "Massicots de bureau"
  ],
  "2442": [
    "Ordinateurs portables",
    "Ordinateurs fixes",
    "Serveurs et stockage",
    "Écrans et périphériques",
    "Équipements réseau",
    "Onduleurs",
    "Tablettes et smartphones",
    "Stations de travail",
    "Disques et sauvegardes externes",
    "Routeurs, commutateurs et points Wi-Fi",
    "Baies et accessoires réseau",
    "Stations d’accueil"
  ],
  "2443": [
    "Imprimantes",
    "Photocopieurs",
    "Scanners",
    "Vidéoprojecteurs",
    "Imprimantes multifonctions",
    "Imprimantes d’étiquettes",
    "Écrans de projection",
    "Systèmes de visioconférence"
  ],
  "2444": [
    "Bureaux et tables",
    "Chaises et fauteuils",
    "Armoires et classeurs",
    "Coffres-forts",
    "Tables de réunion",
    "Caissons et tiroirs",
    "Étagères de rangement",
    "Banques d’accueil",
    "Mobilier de salle d’attente",
    "Bibliothèques de bureau"
  ],
  "2446": [
    "Climatiseurs",
    "Mobilier et équipements d’immeubles loués",
    "Équipements des parties communes louées",
    "Mobilier mis à disposition des locataires"
  ],
  "2447": [
    "Mobilier de logement",
    "Électroménager de logement",
    "Lits et matelas",
    "Tables et chaises de logement",
    "Appareils de cuisine de logement"
  ],
  "2451": [
    "Voitures de service",
    "Motos et scooters",
    "Véhicules utilitaires et pick-up",
    "Camions et tracteurs routiers",
    "Bus et minibus",
    "Remorques et semi-remorques",
    "Berlines et citadines",
    "Fourgonnettes",
    "Ambulances et véhicules spécialisés"
  ],
  "2452": [
    "Locomotives",
    "Wagons",
    "Engins ferroviaires de maintenance"
  ],
  "2453": [
    "Barges",
    "Vedettes fluviales",
    "Pirogues motorisées",
    "Bateaux de transport fluvial"
  ],
  "2454": [
    "Navires",
    "Bateaux maritimes",
    "Bateaux de service maritime"
  ],
  "2455": [
    "Avions",
    "Hélicoptères",
    "Appareils aériens de service"
  ],
  "2456": [
    "Charrettes et voitures hippomobiles"
  ],
  "2458": [
    "Autres véhicules et équipements de transport",
    "Vélos et tricycles de transport",
    "Engins de transport non routier"
  ],
  "2461": [
    "Bovins ou équidés de trait"
  ],
  "2462": [
    "Cheptel reproducteur"
  ],
  "2463": [
    "Chiens de garde"
  ],
  "2465": [
    "Vergers et plantations pérennes"
  ],
  "2468": [
    "Autres animaux durables d’exploitation"
  ],
  "247": [
    "Aménagements d’équipements techniques",
    "Protections fixes de machines",
    "Adaptations d’équipements mobiles"
  ],
  "248": [
    "Réfrigérateurs de cuisine",
    "Congélateurs de cuisine",
    "Cuisinières et fours",
    "Plaques de cuisson",
    "Fours à micro-ondes",
    "Fontaines et distributeurs d’eau",
    "Machines à café",
    "Bouilloires et chauffe-eau mobiles",
    "Mixeurs et robots de cuisine",
    "Balances de cuisine",
    "Lave-vaisselle",
    "Tables et chaises de cuisine",
    "Armoires et étagères de cuisine",
    "Équipements durables de service de repas",
    "Aspirateurs et autolaveuses",
    "Ventilateurs mobiles",
    "Équipements mobiles de sécurité"
  ],
  "2481": [
    "Tableaux et peintures",
    "Sculptures",
    "Objets de collection"
  ],
  "2491": [
    "Machines en cours de fabrication",
    "Outillage industriel en assemblage"
  ],
  "2492": [
    "Matériel agricole en assemblage"
  ],
  "2493": [
    "Emballages récupérables en fabrication"
  ],
  "2494": [
    "Mobilier de bureau en fabrication"
  ],
  "2495": [
    "Matériel roulant en cours de fabrication"
  ],
  "2496": [
    "Immobilisations agricoles en cours"
  ],
  "2497": [
    "Agencements du matériel en cours"
  ],
  "2498": [
    "Autres équipements en cours de fabrication"
  ]
};

export function listAssetCategoryOptions(item: AssetCategoryNode): { value: string; label: string }[] {
  return [
    { value: formatAssetCategory(item), label: formatAssetCategory(item) },
    ...(MATERIAL_TYPES[item.code] ?? []).map((label) => ({
      value: item.code + " - " + label,
      label,
    })),
  ];
}

export function findAssetCategoryPath(value: string) {
  for (const family of FIXED_ASSET_CATEGORY_TREE) {
    for (const group of family.children ?? []) {
      if (listAssetCategoryOptions(group).some((choice) => choice.value === value)) return { family, group, item: group };
      for (const item of group.children ?? []) {
        if (listAssetCategoryOptions(item).some((choice) => choice.value === value)) return { family, group, item };
      }
    }
  }
  return undefined;
}

export function listAssetCategoryChoices(): AssetCategoryChoice[] {
  return FIXED_ASSET_CATEGORY_TREE.flatMap((family) =>
    (family.children ?? []).flatMap((group) => {
      const items = listAssetCategoryAccounts(group);
      return items.flatMap((item) => listAssetCategoryOptions(item).map((choice) => ({
        value: choice.value,
        label: choice.value,
        familyCode: family.code,
        groupCode: group.code,
      })));
    }),
  );
}

export function listAssetCategoryAccounts(group: AssetCategoryNode) {
  const children = group.children ?? [];
  return !children.length || MATERIAL_TYPES[group.code]?.length ? [group, ...children] : children;
}
