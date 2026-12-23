import { useState, useEffect, useRef, useMemo } from 'react';
import { RECIPES } from './data/recipes';
import type { Recipe, ScaledStep, BrewerType } from './types/recipe';
import { RecipeCard } from './components/RecipeCard';
import { RecipeDetailView } from './components/RecipeDetailView';
import { BrewingTimerView } from './components/BrewingTimerView';
import { CustomRecipeCreator } from './components/CustomRecipeCreator';
import { Coffee, Search, ChevronLeft, ChevronRight, Sun, Moon, Plus, Trash2, X } from 'lucide-react';

const THEME_STORAGE_KEY = 'anti_cafe_theme';

export function App() {
  const [selectedCategory, setSelectedCategory] = useState<BrewerType>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Theme state: dark | light, persisted in localStorage
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  // Custom Recipes stored in localStorage
  const [customRecipes, setCustomRecipes] = useState<Recipe[]>(() => {
    try {
      const saved = localStorage.getItem('anti_cafe_custom_recipes');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Navigation state: 'library' | 'detail' | 'timer' | 'custom-creator'
  const [activeRecipe, setActiveRecipe] = useState<Recipe | null>(null);
  const [viewMode, setViewMode] = useState<'library' | 'detail' | 'timer' | 'custom-creator'>('library');

  // Custom delete confirmation modal state
  const [recipeToDelete, setRecipeToDelete] = useState<Recipe | null>(null);

  // Swipe gesture state
  const [swipeOffset, setSwipeOffset] = useState<number>(0);
  const touchStartRef = useRef<{ x: number; y: number; edge: 'left' | 'right' | null } | null>(null);

  // Brewing state
  const [brewConfig, setBrewConfig] = useState<{
    coffeeAmount: number;
    waterAmount: number;
    scaledSteps: ScaledStep[];
    beanName: string;
    iceAmount?: number;
  } | null>(null);

  // Apply theme class to <html>, persist to localStorage, and sync <meta name="theme-color">
  useEffect(() => {
    if (theme === 'light') {
      document.documentElement.classList.add('light');
    } else {
      document.documentElement.classList.remove('light');
    }

    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // storage fallback
    }

    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', theme === 'light' ? '#faf8f5' : '#12100e');
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  // Combine default and custom recipes
  const allRecipes = useMemo(() => {
    return [...customRecipes, ...RECIPES];
  }, [customRecipes]);

  // Compute available categories dynamically
  const categories: BrewerType[] = useMemo(() => {
    const defaultCats = [
      'All',
      '自訂',
      'V60',
      'Chemex',
      'Kalita Wave',
      'Origami',
      '聰明濾杯',
      'Melitta',
      'April',
      '冰手沖',
    ];
    const customCats = customRecipes
      .map((r) => r.category)
      .filter((c) => !defaultCats.includes(c));

    return [...defaultCats, ...Array.from(new Set(customCats))];
  }, [customRecipes]);

  // Dual Edge Swipe Navigation:
  // Restricted strictly to 'library' and 'detail' (準備這一杯).
  // Disabled when in 'timer', 'custom-creator', or when a modal is open.
  useEffect(() => {
    const handleTouchStart = (e: TouchEvent) => {
      if (viewMode === 'timer' || viewMode === 'custom-creator' || recipeToDelete) {
        touchStartRef.current = null;
        return;
      }

      if (document.querySelector('[data-picker-modal]')) {
        touchStartRef.current = null;
        return;
      }

      const touch = e.touches[0];
      const winW = window.innerWidth;

      if (touch.clientX <= 45 && viewMode === 'detail') {
        touchStartRef.current = { x: touch.clientX, y: touch.clientY, edge: 'left' };
      } else if (touch.clientX >= winW - 45 && viewMode === 'library' && activeRecipe) {
        touchStartRef.current = { x: touch.clientX, y: touch.clientY, edge: 'right' };
      } else {
        touchStartRef.current = null;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!touchStartRef.current || !touchStartRef.current.edge) return;
      if (viewMode === 'timer' || viewMode === 'custom-creator' || document.querySelector('[data-picker-modal]')) {
        touchStartRef.current = null;
        setSwipeOffset(0);
        return;
      }

      const touch = e.touches[0];
      const deltaX = touch.clientX - touchStartRef.current.x;
      const deltaY = Math.abs(touch.clientY - touchStartRef.current.y);

      if (touchStartRef.current.edge === 'left' && deltaX > 0 && deltaX > deltaY) {
        setSwipeOffset(Math.min(deltaX, 100));
      } else if (touchStartRef.current.edge === 'right' && deltaX < 0 && Math.abs(deltaX) > deltaY) {
        setSwipeOffset(Math.max(deltaX, -100));
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (!touchStartRef.current || !touchStartRef.current.edge) return;
      if (viewMode === 'timer' || viewMode === 'custom-creator' || document.querySelector('[data-picker-modal]')) {
        touchStartRef.current = null;
        setSwipeOffset(0);
        return;
      }

      const touch = e.changedTouches[0];
      const deltaX = touch.clientX - touchStartRef.current.x;
      const deltaY = Math.abs(touch.clientY - touchStartRef.current.y);

      if (touchStartRef.current.edge === 'left' && deltaX > 65 && deltaX > deltaY) {
        if (viewMode === 'detail') {
          setViewMode('library');
          window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        }
      } else if (touchStartRef.current.edge === 'right' && deltaX < -65 && Math.abs(deltaX) > deltaY) {
        if (viewMode === 'library' && activeRecipe) {
          setViewMode('detail');
          window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        }
      }

      setSwipeOffset(0);
      touchStartRef.current = null;
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, [viewMode, activeRecipe, recipeToDelete]);

  // Filter recipes
  const filteredRecipes = allRecipes.filter((r) => {
    let matchesCategory = false;
    if (selectedCategory === 'All') {
      matchesCategory = true;
    } else if (selectedCategory === '自訂') {
      matchesCategory = Boolean(r.isCustom);
    } else if (selectedCategory === '冰手沖') {
      matchesCategory = r.category === '冰手沖' || Boolean(r.defaultIce && r.defaultIce > 0);
    } else {
      matchesCategory = r.category === selectedCategory;
    }

    const q = searchQuery.toLowerCase();
    const matchesSearch =
      r.name.toLowerCase().includes(q) ||
      r.referenceAuthor.toLowerCase().includes(q) ||
      r.summary.toLowerCase().includes(q);

    return matchesCategory && matchesSearch;
  });

  const handleSelectRecipe = (recipe: Recipe) => {
    setActiveRecipe(recipe);
    setViewMode('detail');
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  };

  const handleCategoryChange = (cat: BrewerType) => {
    setSelectedCategory(cat);
    window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
  };

  const handleStartBrewing = (
    recipe: Recipe,
    coffeeAmount: number,
    waterAmount: number,
    scaledSteps: ScaledStep[],
    beanName: string,
    iceAmount?: number
  ) => {
    setActiveRecipe(recipe);
    setBrewConfig({
      coffeeAmount,
      waterAmount,
      scaledSteps,
      beanName,
      iceAmount,
    });
    setViewMode('timer');
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  };

  // Custom Recipe Persistence
  const handleSaveCustomRecipe = (recipe: Recipe) => {
    setCustomRecipes((prev) => {
      const existingIdx = prev.findIndex((r) => r.id === recipe.id || r.name === recipe.name);
      let updated: Recipe[];
      if (existingIdx !== -1) {
        updated = [...prev];
        updated[existingIdx] = recipe;
      } else {
        updated = [recipe, ...prev];
      }
      try {
        localStorage.setItem('anti_cafe_custom_recipes', JSON.stringify(updated));
      } catch {
        // storage fallback
      }
      return updated;
    });

    setActiveRecipe(recipe);
    setViewMode('detail');
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  };

  const handleDeleteCustomRecipe = (recipeId: string) => {
    setCustomRecipes((prev) => {
      const updated = prev.filter((r) => r.id !== recipeId);
      try {
        localStorage.setItem('anti_cafe_custom_recipes', JSON.stringify(updated));
      } catch {
        // storage fallback
      }
      return updated;
    });

    if (activeRecipe?.id === recipeId) {
      setActiveRecipe(null);
    }
    setRecipeToDelete(null);
  };

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-main)] relative select-none">
      {/* Swipe Feedback Hints */}
      {swipeOffset > 15 && (
        <div
          style={{ transform: `translateX(${swipeOffset * 0.4}px)` }}
          className="fixed left-2 top-1/2 -translate-y-1/2 z-50 w-10 h-10 rounded-full liquid-glass flex items-center justify-center shadow-xl transition-transform"
        >
          <ChevronLeft size={22} />
        </div>
      )}
      {swipeOffset < -15 && (
        <div
          style={{ transform: `translateX(${swipeOffset * 0.4}px)` }}
          className="fixed right-2 top-1/2 -translate-y-1/2 z-50 w-10 h-10 rounded-full liquid-glass flex items-center justify-center shadow-xl transition-transform"
        >
          <ChevronRight size={22} />
        </div>
      )}

      {/* View 1: Recipe Library (模板庫) */}
      {viewMode === 'library' && (
        <div className="pb-14 fade-enter">
          {/* Sticky Header */}
          <header className="sticky top-0 z-30 bg-[var(--bg-primary)]/92 backdrop-blur-md safe-top border-b border-[var(--border-color)] shadow-xs">
            <div className="max-w-md md:max-w-2xl lg:max-w-4xl mx-auto px-4 md:px-6 pb-3">
              {/* Title Bar */}
              <div className="flex items-center justify-between mb-3 pt-1">
                <div className="flex items-center gap-3">
                  {/* Coffee Cup Theme Toggle Button */}
                  <button
                    type="button"
                    onClick={toggleTheme}
                    title={theme === 'dark' ? '切換為淺色模式' : '切換為深色模式'}
                    aria-label={theme === 'dark' ? '切換為淺色模式' : '切換為深色模式'}
                    className="w-11 h-11 rounded-2xl liquid-glass-secondary flex items-center justify-center active:scale-90 cursor-pointer shadow-sm relative"
                  >
                    <Coffee size={20} />
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[var(--accent-coffee)] text-white dark:text-[#140e08] flex items-center justify-center font-bold shadow-xs">
                      {theme === 'dark' ? <Sun size={9} /> : <Moon size={9} />}
                    </span>
                  </button>
                  <div>
                    <h1 className="text-2xl font-serif font-bold text-[var(--text-main)] tracking-wide leading-tight">
                      模板庫
                    </h1>
                    <p className="text-[11px] text-[var(--text-muted)] hidden sm:block">
                      精選 {allRecipes.length} 款手沖咖啡配方
                    </p>
                  </div>
                </div>

                {/* Action Buttons: Add Recipe & Quick Return Badge */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode('custom-creator');
                      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                    }}
                    className="min-h-[40px] px-3.5 py-2 rounded-full liquid-glass text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer active:scale-95"
                  >
                    <Plus size={14} />
                    <span>新增配方</span>
                  </button>

                  {activeRecipe && (
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode('detail');
                        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                      }}
                      className="min-h-[40px] text-xs text-[var(--accent-coffee)] px-3 py-2 rounded-full liquid-glass-secondary flex items-center gap-1 cursor-pointer active:scale-95"
                    >
                      <span className="truncate max-w-[90px] sm:max-w-[140px]">{activeRecipe.name}</span>
                      <ChevronRight size={13} />
                    </button>
                  )}
                </div>
              </div>

              {/* Search & Filter Row */}
              <div className="flex flex-col md:flex-row md:items-center gap-2.5">
                {/* Search Bar */}
                <div className="relative md:w-64 lg:w-72 shrink-0">
                  <Search
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
                  />
                  <input
                    type="text"
                    placeholder="搜尋配方、濾杯或作者..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl pl-10 pr-8 py-2 text-sm text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-coffee)] transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="清除搜尋"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                {/* Category Filter Pills */}
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar flex-1">
                  {categories.map((category) => {
                    const isSelected = selectedCategory === category;
                    return (
                      <button
                        type="button"
                        key={category}
                        onClick={() => handleCategoryChange(category)}
                        className={`px-3.5 py-1.5 text-xs rounded-full whitespace-nowrap transition-[transform,opacity,background-color] duration-150 cursor-pointer ${
                          isSelected
                            ? 'liquid-glass font-bold shadow-md'
                            : 'liquid-glass-secondary text-[var(--text-muted)] hover:text-[var(--text-main)]'
                        }`}
                      >
                        {category === 'All' ? '全部配方' : category}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      setViewMode('custom-creator');
                      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                    }}
                    className="px-3.5 py-1.5 text-xs rounded-full whitespace-nowrap liquid-glass-secondary text-[var(--accent-coffee)] hover:text-[var(--text-main)] flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={12} />
                    <span>新增</span>
                  </button>
                </div>
              </div>
            </div>
          </header>

          {/* Main Content Container */}
          <main className="max-w-md md:max-w-2xl lg:max-w-4xl mx-auto px-4 md:px-6 pt-5">
            {filteredRecipes.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 lg:gap-5">
                {filteredRecipes.map((recipe) => (
                  <RecipeCard
                    key={recipe.id}
                    recipe={recipe}
                    onSelect={handleSelectRecipe}
                    onDelete={recipe.isCustom ? () => setRecipeToDelete(recipe) : undefined}
                  />
                ))}
              </div>
            ) : (
              <div className="py-20 text-center text-[var(--text-muted)] bg-[var(--bg-card)]/50 border border-dashed border-[var(--border-color)] rounded-3xl">
                <p className="text-sm">沒有符合條件的沖煮配方</p>
                {selectedCategory === '自訂' && (
                  <button
                    type="button"
                    onClick={() => setViewMode('custom-creator')}
                    className="mt-4 px-5 py-2.5 rounded-2xl liquid-glass text-xs font-bold cursor-pointer"
                  >
                    建立第一個自訂配方
                  </button>
                )}
              </div>
            )}

            {/* Bottom Footer notes */}
            <footer className="mt-10 pt-6 border-t border-[var(--border-color)] text-center text-xs text-[var(--text-muted)] leading-relaxed space-y-1">
              <p>
                參數依各作者公開發表的配方整理。請依烘焙度與口味調整粉量、水溫與研磨度。
              </p>
              <p className="md:hidden">
                向左滑動右邊緣可快速重回剛才選擇的食譜。
              </p>
            </footer>
          </main>
        </div>
      )}

      {/* View 2: Recipe Detail & Preparation (準備這一杯) */}
      {viewMode === 'detail' && activeRecipe && (
        <RecipeDetailView
          recipe={activeRecipe}
          onBack={() => {
            setViewMode('library');
            window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
          }}
          onStartBrewing={handleStartBrewing}
        />
      )}

      {/* View 3: Brewing Timer (沖煮計時器) */}
      {viewMode === 'timer' && activeRecipe && brewConfig && (
        <BrewingTimerView
          recipe={activeRecipe}
          coffeeAmount={brewConfig.coffeeAmount}
          waterAmount={brewConfig.waterAmount}
          scaledSteps={brewConfig.scaledSteps}
          iceAmount={brewConfig.iceAmount}
          onClose={() => {
            setViewMode('detail');
            window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
          }}
        />
      )}

      {/* View 4: Custom Recipe Creator (自訂食譜) */}
      {viewMode === 'custom-creator' && (
        <CustomRecipeCreator
          onBack={() => {
            setViewMode('library');
            window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
          }}
          onSave={handleSaveCustomRecipe}
          existingRecipes={allRecipes}
        />
      )}

      {/* Custom Delete Confirmation Modal */}
      {recipeToDelete && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-5 fade-enter"
          onClick={() => setRecipeToDelete(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-modal-title"
            className="w-full max-w-xs bg-[var(--bg-card)] border border-[var(--border-color)] rounded-3xl p-6 shadow-2xl text-center animate-pop-in"
          >
            <div className="w-12 h-12 rounded-full bg-red-500/15 text-red-500 flex items-center justify-center mx-auto mb-3">
              <Trash2 size={22} />
            </div>

            <h3 id="delete-modal-title" className="text-lg font-serif font-bold text-[var(--text-main)] mb-1.5">
              刪除自訂配方？
            </h3>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed mb-5">
              確定要刪除「{recipeToDelete.name}」嗎？刪除後無法復原。
            </p>

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setRecipeToDelete(null)}
                className="flex-1 min-h-[44px] py-2.5 rounded-2xl liquid-glass-secondary font-medium text-xs cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => handleDeleteCustomRecipe(recipeToDelete.id)}
                className="flex-1 min-h-[44px] py-2.5 rounded-2xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs transition-colors cursor-pointer shadow-md"
              >
                確認刪除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
