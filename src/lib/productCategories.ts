export interface CategoryGroupDef {
  id: string;
  label: string;
  legacyAliases?: string[];
  subcategories: string[];
}

export const UNIVERSAL_CATEGORY_GROUPS: CategoryGroupDef[] = [
  {
    id: 'grocery',
    label: 'Grocery & Food',
    legacyAliases: ['Grocery', 'Grains & Pulses', 'Dairy', 'Spices', 'Snacks', 'Beverages', 'Edible Oils & Ghee', 'Bakery', 'Frozen Food', 'Dry Fruits & Nuts', 'Atta, Rice & Dal', 'Chocolates & Sweets', 'food', 'किराणा'],
    subcategories: [
      'Rice, Wheat, Sugar & Salt',
      'Cooking Oil, Ghee & Butter',
      'Dal, Pulses & Grains',
      'Spices & Masala',
      'Biscuits, Cookies & Chocolates',
      'Chips, Namkeen & Snacks',
      'Noodles & Pasta',
      'Tea & Coffee',
      'Soft Drinks, Juices & Water',
      'Breakfast Products',
      'Dairy Products',
      'Frozen Foods',
      'Papad, Pickles & Sauces'
    ]
  },
  {
    id: 'personal_care',
    label: 'Personal Care & Cosmetics',
    legacyAliases: ['Personal Care'],
    subcategories: [
      'Shampoo',
      'Conditioner',
      'Hair Oil',
      'Face Wash',
      'Soap',
      'Body Lotion',
      'Perfumes',
      'Deodorants',
      'Sunscreen',
      'Makeup Products',
      'Skin Care',
      'Hair Care',
      'Oral Care'
    ]
  },
  {
    id: 'home_household',
    label: 'Home & Household',
    legacyAliases: ['Home Care', 'Pooja & Agarbatti'],
    subcategories: [
      'Cleaning Products',
      'Detergents',
      'Dishwash',
      'Floor Cleaners',
      'Air Fresheners',
      'Kitchen Accessories',
      'Plastic Products',
      'Storage Containers',
      'Home Appliances',
      'Batteries',
      'Lighting Products'
    ]
  },
  {
    id: 'electronics',
    label: 'Electronics',
    subcategories: [
      'Mobile Accessories',
      'Chargers',
      'USB Cables',
      'Earphones',
      'Headphones',
      'Speakers',
      'Computer Accessories',
      'Keyboards',
      'Mouse',
      'Power Banks',
      'Smart Watches',
      'Electronic Gadgets'
    ]
  },
  {
    id: 'gym_fitness',
    label: 'Gym & Fitness',
    subcategories: [
      'Whey Protein',
      'Plant Protein',
      'Creatine',
      'Sports Nutrition',
      'Protein Bars',
      'Energy Bars',
      'Multivitamins',
      'Fitness Accessories',
      'Gym Gloves',
      'Wrist Wraps',
      'Resistance Bands',
      'Dumbbells',
      'Shakers',
      'Gym Bottles',
      'Fitness Clothing',
      'Yoga Mats',
      'Foam Rollers'
    ]
  },
  {
    id: 'sports',
    label: 'Sports Products',
    subcategories: [
      'Cricket Accessories',
      'Football Accessories',
      'Badminton Accessories',
      'Sports Shoes',
      'Sports Clothing',
      'Fitness Equipment',
      'Sports Bags'
    ]
  },
  {
    id: 'stationery',
    label: 'Stationery & Office',
    legacyAliases: ['Stationery'],
    subcategories: [
      'Pens',
      'Pencils',
      'Notebooks',
      'Registers',
      'Files',
      'Paper',
      'Office Supplies',
      'Art Supplies',
      'School Supplies'
    ]
  },
  {
    id: 'baby_kids',
    label: 'Baby & Kids',
    legacyAliases: ['Baby Care'],
    subcategories: [
      'Baby Care',
      'Baby Food',
      'Baby Accessories',
      'Toys',
      'Kids Products'
    ]
  },
  {
    id: 'hardware',
    label: 'Hardware & Tools',
    subcategories: [
      'Hand Tools',
      'Electrical Accessories',
      'Plumbing Products',
      'Paint Accessories',
      'Fasteners',
      'Household Repair Products'
    ]
  },
  {
    id: 'pet',
    label: 'Pet Products',
    subcategories: [
      'Dog Food',
      'Cat Food',
      'Pet Accessories',
      'Pet Care'
    ]
  },
  {
    id: 'clothing',
    label: 'Clothing & Accessories',
    subcategories: [
      'T-Shirts',
      'Shirts',
      'Track Pants',
      'Socks',
      'Shoes',
      'Bags',
      'Belts',
      'Wallets'
    ]
  },
  {
    id: 'other_retail',
    label: 'Other Retail Products',
    legacyAliases: ['Other'],
    subcategories: [
      'Gift Items',
      'Festival Products',
      'Travel Accessories',
      'Automobile Accessories',
      'Kitchen Appliances',
      'General Merchandise'
    ]
  }
];

export const LEGACY_KIRANA_CATEGORIES: string[] = [
  'Dairy',
  'Snacks',
  'Beverages',
  'Grains & Pulses',
  'Spices',
  'Personal Care',
  'Home Care',
  'Bakery',
  'Frozen Food',
  'Edible Oils & Ghee',
  'Dry Fruits & Nuts',
  'Pooja & Agarbatti',
  'Baby Care',
  'Stationery',
  'Other'
];

export const ALL_DEFAULT_CATEGORIES: string[] = Array.from(
  new Set([
    ...UNIVERSAL_CATEGORY_GROUPS.map((g) => g.label),
    ...LEGACY_KIRANA_CATEGORIES
  ])
);

export function getSubcategoriesForCategory(categoryName: string): string[] {
  const target = String(categoryName || '').trim().toLowerCase();
  if (!target) return [];
  for (const grp of UNIVERSAL_CATEGORY_GROUPS) {
    if (
      grp.label.toLowerCase() === target ||
      (grp.legacyAliases || []).some((a) => a.toLowerCase() === target)
    ) {
      return grp.subcategories;
    }
  }
  return [];
}
