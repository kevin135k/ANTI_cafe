import React from 'react';
import type { Recipe } from '../types/recipe';
import { ChevronRight, Trash2 } from 'lucide-react';

interface RecipeCardProps {
  recipe: Recipe;
  onSelect: (recipe: Recipe) => void;
  onDelete?: (recipeId: string) => void;
}

export const RecipeCard: React.FC<RecipeCardProps> = ({ recipe, onSelect, onDelete }) => {
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const totalDuration =
    recipe.steps.reduce((acc, step) => acc + step.duration, 0) ||
    recipe.totalTimeSeconds;

  const hasIce = Boolean(recipe.defaultIce && recipe.defaultIce > 0);
  const totalLiquid = recipe.defaultWater + (recipe.defaultIce || 0);
  const ratioText = hasIce
    ? `1:${(totalLiquid / recipe.defaultCoffee).toFixed(1)} (含冰)`
    : recipe.ratio;

  return (
    <article className="bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--accent-coffee)]/60 rounded-3xl p-5 transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-lg shadow-md text-left flex flex-col h-full">
      {/* Top badges & author */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="px-2.5 py-0.5 text-xs font-medium rounded-full bg-[var(--bg-card-sub)] text-[var(--accent-coffee)] border border-[var(--border-color)] shrink-0">
            {recipe.category}
          </span>
          {recipe.isCustom && (
            <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-[var(--accent-coffee)]/18 text-[var(--accent-coffee)] border border-[var(--accent-coffee)]/35 shrink-0">
              自訂
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span className="text-xs text-[var(--text-muted)] truncate max-w-[140px]">
            {recipe.referenceAuthor}
          </span>
          {recipe.isCustom && onDelete && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(recipe.id);
              }}
              title="刪除此配方"
              aria-label={`刪除 ${recipe.name}`}
              className="w-11 h-11 -mr-2.5 -my-2 rounded-full text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 transition-colors flex items-center justify-center cursor-pointer"
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Title */}
      <h3 className="text-xl sm:text-2xl font-serif font-bold text-[var(--text-main)] mb-2 tracking-wide leading-snug">
        {recipe.name}
      </h3>

      {/* Meta Specs Bar */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-muted)] mb-3 tabular-nums">
        <span className="font-semibold text-[var(--text-main)]">{recipe.defaultCoffee}g</span>
        <span aria-hidden="true">•</span>
        <span className="font-semibold text-[var(--text-main)]">
          {hasIce ? `熱水 ${recipe.defaultWater}g` : `${recipe.defaultWater}g`}
        </span>
        {hasIce && (
          <>
            <span aria-hidden="true">•</span>
            <span className="text-[var(--accent-ice)] font-medium">
              冰塊 {recipe.defaultIce}g
            </span>
            <span aria-hidden="true">•</span>
            <span className="font-semibold text-[var(--text-main)]">
              總液量 {totalLiquid}g
            </span>
          </>
        )}
        <span aria-hidden="true">•</span>
        <span>{recipe.temperature}°C</span>
        <span aria-hidden="true">•</span>
        <span>{formatTime(recipe.totalTimeSeconds)}</span>
        <span aria-hidden="true">•</span>
        <span className="text-[var(--accent-coffee)] font-semibold">{ratioText}</span>
      </div>

      {/* Proportional Timeline Bar */}
      <div
        className="flex items-center gap-1 w-full h-2 mb-3.5 bg-[var(--bg-card-sub)] rounded-full p-0.5 overflow-hidden border border-[var(--border-color)]/60"
        aria-label={`共 ${recipe.steps.length} 個沖煮步驟`}
      >
        {recipe.steps.map((step, idx) => {
          const widthPercent = Math.max(5, (step.duration / totalDuration) * 100);
          const isPour = step.type === 'pour';
          return (
            <div
              key={step.id ?? idx}
              title={`${step.title} (${step.duration}s)`}
              style={{ width: `${widthPercent}%` }}
              className={`h-full rounded-full ${
                isPour
                  ? 'bg-[var(--accent-coffee)]'
                  : 'bg-[var(--border-color)]'
              }`}
            />
          );
        })}
      </div>

      {/* Concise Recipe Summary */}
      <p className="text-sm text-[var(--text-muted)] leading-relaxed mb-3.5 line-clamp-2">
        {recipe.summary}
      </p>

      {/* Flavor & Grind Advice (Compact 2-column or stacked) */}
      <div className="space-y-2 mb-4 text-xs bg-[var(--bg-card-sub)]/70 border border-[var(--border-color)]/70 rounded-2xl p-3">
        <div>
          <span className="text-[var(--accent-coffee)] font-semibold mr-1.5">
            研磨與風味
          </span>
          <span className="text-[var(--text-muted)] leading-relaxed line-clamp-2">
            {recipe.grindAndFlavor}
          </span>
        </div>
        <div>
          <span className="text-[var(--accent-coffee)] font-semibold mr-1.5">
            豆子搭配
          </span>
          <span className="text-[var(--text-muted)] leading-relaxed line-clamp-2">
            {recipe.beanPairing}
          </span>
        </div>
      </div>

      {/* Action Button */}
      <button
        type="button"
        onClick={() => onSelect(recipe)}
        className="mt-auto w-full min-h-[44px] py-3 px-4 liquid-glass font-bold text-sm rounded-2xl flex items-center justify-center gap-2 cursor-pointer shadow-md active:scale-[0.98]"
      >
        <span>開始沖煮</span>
        <ChevronRight size={16} />
      </button>
    </article>
  );
};
export default RecipeCard;
