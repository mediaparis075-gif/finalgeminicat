import { Credentials, WPCategory } from '../types';

// La validation via /users/me est robuste et conservée.
export const validateWpConnection = async (credentials: Credentials): Promise<boolean> => {
  const { wpUrl, username, appPassword } = credentials;
  const auth = btoa(`${username}:${appPassword}`);
  try {
    const response = await fetch(`${wpUrl}/wp-json/wp/v2/users/me?context=edit`, {
      headers: {
        'Authorization': `Basic ${auth}`,
      }
    });
    return response.ok;
  } catch (error) {
    console.error('Erreur de validation de la connexion WordPress:', error);
    return false;
  }
};

// Mise à jour pour récupérer toutes les catégories avec pagination.
export const getCategories = async (credentials: Credentials): Promise<WPCategory[]> => {
  const { wpUrl, username, appPassword } = credentials;
  const auth = btoa(`${username}:${appPassword}`);
  let allCategories: WPCategory[] = [];
  let page = 1;
  let totalPages = 1;

  try {
    do {
      const response = await fetch(`${wpUrl}/wp-json/wp/v2/product_cat?per_page=100&page=${page}&_fields=id,name`, {
        headers: { 'Authorization': `Basic ${auth}` }
      });

      if (!response.ok) {
          throw new Error(`Erreur HTTP: ${response.status}`);
      }

      if (page === 1) {
        totalPages = parseInt(response.headers.get('X-WP-TotalPages') || '1', 10);
      }
      
      const categories: WPCategory[] = await response.json();
      allCategories = allCategories.concat(categories);
      page++;

    } while (page <= totalPages);
    
    return allCategories;

  } catch (error) {
    console.error('Erreur lors de la récupération des catégories:', error);
    throw error;
  }
};

// Helper to fetch all categories with all data for editing, handling pagination.
const getAllCategoriesForEditing = async (credentials: Credentials): Promise<WPCategory[]> => {
    const { wpUrl, username, appPassword } = credentials;
    const auth = btoa(`${username}:${appPassword}`);
    let allCategories: WPCategory[] = [];
    let page = 1;
    let totalPages = 1;
  
    try {
      do {
        const response = await fetch(`${wpUrl}/wp-json/wp/v2/product_cat?per_page=100&page=${page}&context=edit`, {
          headers: {
            'Authorization': `Basic ${auth}`,
          }
        });
    
        if (!response.ok) {
          throw new Error(`Erreur HTTP: ${response.status}`);
        }
    
        if (page === 1) {
          totalPages = parseInt(response.headers.get('X-WP-TotalPages') || '1', 10);
        }
    
        const categories: WPCategory[] = await response.json();
        allCategories = allCategories.concat(categories);
        page++;
    
      } while (page <= totalPages);
      
      return allCategories;

    } catch(error) {
      console.error('Erreur lors de la récupération de toutes les catégories pour édition:', error);
      throw error;
    }
  };

// Normalise une chaîne de caractères pour une correspondance plus souple.
// "e-liquide CBG9 légal" -> "eliquidecbg9legal"
const normalizeString = (str: string) => str.toLowerCase().replace(/[^a-z0-9]/gi, '');

// Mise à jour pour utiliser une recherche côté client beaucoup plus robuste.
export const getCategoryByName = async (credentials: Credentials, categoryName: string): Promise<{ exactMatch: WPCategory | null, suggestions: WPCategory[] }> => {
  try {
    const allCategories = await getAllCategoriesForEditing(credentials);
    const lowerCaseCategoryName = categoryName.toLowerCase();
    
    // 1. Cherche une correspondance exacte (insensible à la casse) en premier.
    const exactCaseInsensitiveMatch = allCategories.find(cat => cat.name.toLowerCase() === lowerCaseCategoryName);
    if (exactCaseInsensitiveMatch) {
      return { exactMatch: exactCaseInsensitiveMatch, suggestions: [] };
    }

    // 2. Si aucune correspondance exacte, essaie une correspondance normalisée (ignore les espaces, tirets, etc.).
    const normalizedCategoryName = normalizeString(categoryName);
    const normalizedExactMatch = allCategories.find(cat => normalizeString(cat.name) === normalizedCategoryName);
    if (normalizedExactMatch) {
      return { exactMatch: normalizedExactMatch, suggestions: [] };
    }

    // 3. Si toujours pas de correspondance, trouve des suggestions où le terme de recherche normalisé fait partie du nom de la catégorie.
    const suggestions = allCategories.filter(cat => 
      normalizeString(cat.name).includes(normalizedCategoryName)
    ).slice(0, 5); // Limite à 5 suggestions
    
    return { exactMatch: null, suggestions };

  } catch (error) {
    console.error(`Erreur lors de la recherche de la catégorie "${categoryName}":`, error);
    throw error;
  }
};


// Retour à la méthode de mise à jour standard via l'API REST de WordPress
export const updateCategoryMetadata = async (credentials: Credentials, categoryId: number, updateData: Partial<WPCategory>): Promise<WPCategory> => {
  const { wpUrl, username, appPassword } = credentials;
  const auth = btoa(`${username}:${appPassword}`);
  
  try {
    const payload: { [key: string]: any } = {};
    const meta: { [key: string]: any } = {};

    // Mappage des champs standards
    if (updateData.name) payload.name = updateData.name;
    if (updateData.slug) payload.slug = updateData.slug;
    if (updateData.description !== undefined) payload.description = updateData.description;

    // Mappage des champs Yoast dans un objet 'meta', comme attendu par l'API standard
    if (updateData._yoast_wpseo_title !== undefined) meta._yoast_wpseo_title = updateData._yoast_wpseo_title;
    if (updateData._yoast_wpseo_metadesc !== undefined) meta._yoast_wpseo_metadesc = updateData._yoast_wpseo_metadesc;
    if (updateData._yoast_wpseo_focuskw !== undefined) meta._yoast_wpseo_focuskw = updateData._yoast_wpseo_focuskw;

    if (Object.keys(meta).length > 0) {
      payload.meta = meta;
    }

    const response = await fetch(`${wpUrl}/wp-json/wp/v2/product_cat/${categoryId}`, {
      method: 'POST', // POST est utilisé pour les mises à jour dans l'API WP
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Erreur de mise à jour:', errorText);
      throw new Error(`Erreur HTTP: ${response.status}, détails: ${errorText}`);
    }

    return await response.json();
  } catch (error) {
    console.error('Erreur lors de la mise à jour de la catégorie:', error);
    throw error;
  }
};