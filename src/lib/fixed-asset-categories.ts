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
  "2411": [
    "Machines de production",
    "Groupes électrogènes",
    "Compresseurs industriels",
    "Pompes industrielles",
    "Engins de chantier",
    "Chariots élévateurs"
  ],
  "2412": [
    "Outillage électrique",
    "Outillage manuel",
    "Appareils de mesure",
    "Postes à souder"
  ],
  "2413": [
    "Caisses et terminaux de vente",
    "Vitrines réfrigérées",
    "Balances commerciales",
    "Rayonnages commerciaux"
  ],
  "2414": [
    "Outils de manutention",
    "Outillage de point de vente"
  ],
  "2421": [
    "Tracteurs agricoles",
    "Moissonneuses",
    "Matériel d’irrigation"
  ],
  "2422": [
    "Charrues",
    "Semoirs",
    "Pulvérisateurs"
  ],
  "2441": [
    "Calculatrices",
    "Destructeurs de documents",
    "Relieuses et plastifieuses"
  ],
  "2442": [
    "Ordinateurs portables",
    "Ordinateurs fixes",
    "Serveurs et stockage",
    "Écrans et périphériques",
    "Équipements réseau",
    "Onduleurs",
    "Tablettes et smartphones"
  ],
  "2443": [
    "Imprimantes",
    "Photocopieurs",
    "Scanners",
    "Vidéoprojecteurs"
  ],
  "2444": [
    "Bureaux et tables",
    "Chaises et fauteuils",
    "Armoires et classeurs",
    "Coffres-forts"
  ],
  "2446": [
    "Climatiseurs",
    "Mobilier et équipements d’immeubles loués"
  ],
  "2447": [
    "Mobilier de logement",
    "Électroménager de logement"
  ],
  "2451": [
    "Voitures de service",
    "Motos et scooters",
    "Véhicules utilitaires et pick-up",
    "Camions et tracteurs routiers",
    "Bus et minibus",
    "Remorques et semi-remorques"
  ],
  "2452": [
    "Locomotives",
    "Wagons"
  ],
  "2453": [
    "Barges",
    "Vedettes fluviales"
  ],
  "2454": [
    "Navires",
    "Bateaux maritimes"
  ],
  "2455": [
    "Avions",
    "Hélicoptères"
  ],
  "2458": [
    "Autres véhicules et équipements de transport"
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
      if (formatAssetCategory(group) === value) return { family, group, item: group };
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
      const items = group.children?.length ? group.children : [group];
      return items.flatMap((item) => listAssetCategoryOptions(item).map((choice) => ({
        value: choice.value,
        label: choice.value,
        familyCode: family.code,
        groupCode: group.code,
      })));
    }),
  );
}
