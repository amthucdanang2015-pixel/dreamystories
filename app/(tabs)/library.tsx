import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  Pressable,
  Animated,
  Easing,
  Keyboard,
} from 'react-native';
import { ArrowDownToLine, Check, Headphones, Lock, Search } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'expo-router';
import { Layout, Spacing, Typography, TouchTarget } from '../../src/constants/theme';
import { createThemedStyles, useTheme } from '../../src/theme';
import { StoryCard } from '../../src/components/story/StoryCard';
import { FreeStoryShelf } from '../../src/components/story/FreeStoryShelf';
import { SHELF_NOTE_ICON, ShelfNote } from '../../src/components/story/ShelfNote';
import { useSubscriptionStore } from '../../src/store/subscriptionStore';
import {
  Button,
  Chip,
  CollapsingHeaderScreen,
  EmptyState,
  IconButton,
  ScreenHeader,
  SearchField,
  SectionHeader,
  Segmented,
  type SectionCollapse,
} from '../../src/components/ui';
import { BUNDLED_STORIES } from '../../src/data/stories';
import { useFreeStories } from '../../src/hooks/useFreeStories';
import { Story } from '../../src/types/story';
import { useProgressStore } from '../../src/store/progressStore';
import { describeProgress, ReadingState } from '../../src/hooks/useStoryProgress';
import { storyMatchesQuery } from '../../src/utils/storySearch';
import { storyCategory } from '../../src/i18n/storyMeta';
import { useResponsiveLayout } from '../../src/hooks/useResponsiveLayout';
import { gridColumns, gridItemWidth } from '../../src/utils/responsiveLayout';
import { isFreeStory } from '../../src/constants/entitlements';
import { SectionDownloadBar } from '../../src/components/downloads/SectionDownloadBar';

type StatusFilter = 'all' | 'reading' | 'finished';
type SectionKey = 'free' | 'premium';
/** Sections with more stories than this get a collapse control. */
const COLLAPSIBLE_MIN = 2;
/** Category filter: a story category from the data, or every category. */
const ALL_CATEGORIES = null;

const MAX_CONTENT = Layout.maxWidth.browse;

export default function LibraryScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const styles = useStyles();
  const { colors, type } = useTheme();
  const layout = useResponsiveLayout();
  const { contentWidth: contentW } = layout.frame(MAX_CONTENT);
  const progressMap = useProgressStore((s) => s.progressMap);
  const isPremiumUser = useSubscriptionStore((s) => s.entitlement.isPremium);
  // Free stories come from Cloudinary; premium stories are bundled.
  const free = useFreeStories();
  /** What the Library's filters, counts and search cover. */
  const libraryStories: Story[] = useMemo(() => [...free.stories, ...BUNDLED_STORIES], [free.stories]);
  const [category, setCategory] = useState<string | null>(ALL_CATEGORIES);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [collapsed, setCollapsed] = useState<Record<SectionKey, boolean>>({
    free: false,
    premium: false,
  });

  // ── Search mode ──────────────────────────────────────────────
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<TextInput>(null);
  const scrollRef = useRef<ScrollView>(null);
  const reveal = useRef(new Animated.Value(0)).current;
  // The closed header's height, so the search row occupies exactly the same
  // space and the filters, chips and grid below never move.
  const [headerH, setHeaderH] = useState<number | null>(null);

  useEffect(() => {
    if (!searchOpen) return;
    reveal.setValue(0);
    Animated.timing(reveal, {
      toValue: 1,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    // Focus after the first frame so the keyboard opens reliably on Android.
    const t = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [searchOpen, reveal]);

  // The search field lives in the large header: bring it back into view
  // when search is opened from the collapsed bar.
  const openSearch = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    setSearchOpen(true);
  }, []);
  const closeSearch = useCallback(() => {
    Keyboard.dismiss();
    Animated.timing(reveal, {
      toValue: 0,
      duration: 160,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      setQuery('');
      setSearchOpen(false);
    });
  }, [reveal]);

  // Filters come from the stories' real categories, in first-seen order.
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of libraryStories) counts.set(s.category, (counts.get(s.category) ?? 0) + 1);
    return [[ALL_CATEGORIES, libraryStories.length] as const, ...Array.from(counts.entries())];
  }, [libraryStories]);

  const stateOf = (s: Story): ReadingState => describeProgress(s, progressMap[s.id] ?? null).state;
  const finished = libraryStories.filter((s) => stateOf(s) === 'finished').length;
  const reading = libraryStories.filter((s) => stateOf(s) === 'reading').length;

  // Search, status and category filters all apply together.
  const visibleStories = libraryStories.filter(
    (s) =>
      (category === ALL_CATEGORIES || s.category === category) &&
      (status === 'all' || stateOf(s) === status) &&
      storyMatchesQuery(s, query)
  );
  // One free collection first (every free story, streamed from Cloudinary,
  // in catalogue order); the bundled Premium shelf follows.
  const freeStories = visibleStories.filter((s) => isFreeStory(s.id));
  const premiumStories = visibleStories.filter((s) => !isFreeStory(s.id));
  const searching = query.trim().length > 0;
  const filtersActive = category !== ALL_CATEGORIES || status !== 'all';
  // The free shelf also shows while it loads, fails or is empty, so an
  // unfiltered Library always explains where the free stories are.
  const freeUnsettled = free.status !== 'ready' || free.stories.length === 0;
  const showFreeShelf = freeStories.length > 0 || (freeUnsettled && !searching && !filtersActive);

  // Responsive grid: 2 columns on phones, as many readable covers as fit on tablets.
  const gap = Spacing.md;
  const cols = gridColumns(contentW, Layout.minCoverWidth, gap, { min: 2 });
  const cardW = gridItemWidth(contentW, cols, gap);

  const openStory = (story: Story) => router.push(`/story/${story.id}`);

  // Sections with more than two stories can be folded away; all start open,
  // and filtering or searching never changes what the user chose.
  const toggleSection = (key: SectionKey) => setCollapsed((c) => ({ ...c, [key]: !c[key] }));
  const collapseFor = (key: SectionKey, title: string, count: number): SectionCollapse | undefined =>
    count > COLLAPSIBLE_MIN
      ? {
          expanded: !collapsed[key],
          onToggle: () => toggleSection(key),
          accessibilityLabel: collapsed[key]
            ? t('library.expandSection', { title })
            : t('library.collapseSection', { title }),
        }
      : undefined;
  const renderGrid = (key: SectionKey, stories: Story[]) =>
    stories.length > COLLAPSIBLE_MIN && collapsed[key] ? null : (
      <View style={[styles.grid, { gap, paddingHorizontal: layout.gutter }]}>
        {stories.map((story) => (
          <StoryCard key={story.id} story={story} onPress={openStory} width={cardW} />
        ))}
      </View>
    );
  const subtitleVars = { count: libraryStories.length, reading, finished };
  const subtitle =
    reading && finished
      ? t('library.subtitleReadingFinished', subtitleVars)
      : reading
        ? t('library.subtitleReading', subtitleVars)
        : finished
          ? t('library.subtitleFinished', subtitleVars)
          : t('library.subtitle', subtitleVars);

  return (
    <CollapsingHeaderScreen
      compactTitle={t('library.title')}
      maxWidth={MAX_CONTENT}
      scrollRef={scrollRef}
      scrollViewProps={{ keyboardShouldPersistTaps: 'handled', keyboardDismissMode: 'on-drag' }}
      header={
        searchOpen ? (
          <Animated.View
            style={[
              styles.searchHeader,
              { paddingHorizontal: layout.gutter },
              headerH ? { minHeight: headerH } : null,
              {
                opacity: reveal,
                transform: [
                  { translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [-6, 0] }) },
                  { scale: reveal.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) },
                ],
              },
            ]}
          >
            <Text style={[type.eyebrow, styles.searchEyebrow]}>{t('library.searchEyebrow')}</Text>
            <View style={styles.searchRow}>
              <SearchField
                ref={inputRef}
                value={query}
                onChangeText={setQuery}
                placeholder={t('library.searchPlaceholder')}
                accessibilityLabel={t('library.searchA11y')}
                onSubmitEditing={() => Keyboard.dismiss()}
              />
              <Pressable
                onPress={closeSearch}
                hitSlop={6}
                style={({ pressed }) => [styles.cancel, pressed && { opacity: 0.6 }]}
                accessibilityRole="button"
                accessibilityLabel={t('library.closeSearch')}
              >
                <Text style={styles.cancelText}>{t('common.cancel')}</Text>
              </Pressable>
            </View>
            <Text style={styles.resultText} numberOfLines={1} accessibilityLiveRegion="polite">
              {searching ? t('library.results', { count: visibleStories.length }) : t('library.searchHint')}
            </Text>
          </Animated.View>
        ) : (
          <View onLayout={(e) => setHeaderH(e.nativeEvent.layout.height)}>
            <ScreenHeader eyebrow={t('library.eyebrow')} title={t('library.title')} subtitle={subtitle} />
          </View>
        )
      }
      actions={
        searchOpen ? null : (
          <View style={styles.headerActions}>
            <IconButton
              onPress={() => router.push('/downloads')}
              accessibilityLabel={t('downloads.openA11y')}
              variant="outline"
              size={TouchTarget}
            >
              <ArrowDownToLine size={20} color={colors.textPrimary} strokeWidth={2} />
            </IconButton>
            <IconButton
              onPress={openSearch}
              accessibilityLabel={t('library.openSearch')}
              variant="outline"
              size={TouchTarget}
            >
              <Search size={20} color={colors.textPrimary} strokeWidth={2} />
            </IconButton>
          </View>
        )
      }
      // The primary filter stays reachable: it pins under the compact bar.
      sticky={
        <View style={[{ paddingHorizontal: layout.gutter }, !layout.isCompact && styles.statusRowWide]}>
          <Segmented
            accessibilityLabel={t('library.statusA11y')}
            options={[
              ['all', t('library.statusAll')],
              ['reading', t('library.statusReading')],
              ['finished', t('library.statusFinished')],
            ]}
            value={status}
            onChange={(v) => setStatus(v as StatusFilter)}
          />
        </View>
      }
    >
      {/* Clipped to the centred column, with a gutter at both ends so the first
          and last chips never sit against the screen edge. */}
      <View style={[styles.center, styles.filterClip]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterScroll}
          contentContainerStyle={[styles.filterRow, { paddingHorizontal: layout.gutter }]}
        >
          {categories.map(([cat, count]) => (
            <Chip
              key={cat ?? 'all'}
              label={cat === ALL_CATEGORIES ? t('library.categoryAll') : storyCategory(t, cat)}
              count={count}
              active={cat === category}
              onPress={() => setCategory(cat)}
            />
          ))}
        </ScrollView>
      </View>

      <View style={styles.center}>
        {visibleStories.length > 0 || showFreeShelf ? (
          <>
            {showFreeShelf ? (
              <FreeStoryShelf
                count={freeStories.length}
                status={free.status}
                refreshing={free.refreshing}
                stale={free.stale}
                catalogEmpty={free.status === 'ready' && free.stories.length === 0}
                onRetry={free.retry}
                collapse={collapseFor('free', t('library.freeShelfTitle'), freeStories.length)}
                collapsed={freeStories.length > COLLAPSIBLE_MIN && collapsed.free}
                cardWidth={cardW}
                columns={cols}
                gap={gap}
              >
                {freeStories.length > COLLAPSIBLE_MIN && collapsed.free ? null : (
                  // "Download all" covers the whole free shelf, not just the filtered view.
                  <SectionDownloadBar stories={free.stories} scope="free" />
                )}
                {renderGrid('free', freeStories)}
              </FreeStoryShelf>
            ) : null}
            {premiumStories.length > 0 ? (
              <View style={styles.section}>
                <SectionHeader
                  eyebrow={t(isPremiumUser ? 'library.premiumShelfEyebrowUnlocked' : 'library.premiumShelfEyebrow', {
                    count: premiumStories.length,
                  })}
                  title={t('library.premiumTitle')}
                  collapse={collapseFor('premium', t('library.premiumTitle'), premiumStories.length)}
                />
                {premiumStories.length > COLLAPSIBLE_MIN && collapsed.premium ? null : (
                  // Text is bundled (reads offline); narration streams or is downloaded.
                  <ShelfNote
                    accessibilityLabel={t(isPremiumUser ? 'library.premiumNoteUnlockedA11y' : 'library.premiumNoteA11y')}
                    items={[
                      isPremiumUser
                        ? { icon: <Check {...SHELF_NOTE_ICON} color={colors.accent} />, label: t('library.premiumNoteUnlocked') }
                        : { icon: <Lock {...SHELF_NOTE_ICON} color={colors.textAccent} />, label: t('library.premiumNoteUnlock') },
                      { icon: <Headphones {...SHELF_NOTE_ICON} color={colors.textMuted} />, label: t('library.premiumNoteOffline') },
                    ]}
                  />
                )}
                {premiumStories.length > COLLAPSIBLE_MIN && collapsed.premium ? null : (
                  <SectionDownloadBar stories={BUNDLED_STORIES} scope="premium" />
                )}
                {renderGrid('premium', premiumStories)}
              </View>
            ) : null}
          </>
        ) : (
          searching ? (
            <EmptyState
              title={t('library.noMatchTitle', { query: query.trim() })}
              message={filtersActive ? t('library.noMatchFilteredMessage') : t('library.noMatchMessage')}
              action={
                <View style={styles.emptyActions}>
                  <Button
                    label={t('library.clearSearch')}
                    variant="secondary"
                    onPress={() => {
                      setQuery('');
                      inputRef.current?.focus();
                    }}
                  />
                  {filtersActive ? (
                    <Button
                      label={t('library.searchAllShelves')}
                      variant="ghost"
                      onPress={() => {
                        setCategory(ALL_CATEGORIES);
                        setStatus('all');
                      }}
                    />
                  ) : null}
                </View>
              }
            />
          ) : (
            <EmptyState
              title={
                status === 'finished'
                  ? t('library.emptyFinishedTitle')
                  : status === 'reading'
                    ? t('library.emptyReadingTitle')
                    : t('library.emptyTitle')
              }
              message={
                status === 'finished'
                  ? t('library.emptyFinishedMessage')
                  : status === 'reading'
                    ? t('library.emptyReadingMessage')
                    : t('library.emptyMessage')
              }
              action={
                <Button
                  label={t('library.showAll')}
                  variant="secondary"
                  onPress={() => {
                    setCategory(ALL_CATEGORIES);
                    setStatus('all');
                  }}
                />
              }
            />
          )
        )}
      </View>
    </CollapsingHeaderScreen>
  );
}

const useStyles = createThemedStyles((t) => ({
  center: { width: '100%', maxWidth: MAX_CONTENT, alignSelf: 'center' },
  // Three short options don't need the whole width of a tablet.
  statusRowWide: { maxWidth: 520 },
  filterClip: { overflow: 'hidden', marginBottom: Spacing.lg },
  filterScroll: { flexGrow: 0 },
  filterRow: { gap: Spacing.sm, alignItems: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Spacing.lg },
  section: { marginBottom: Spacing.lg + 4 },
  // Same box as ScreenHeader, so opening search never shifts the page.
  searchHeader: {
    paddingTop: Spacing.xs,
    paddingBottom: Spacing.md,
  },
  searchEyebrow: { color: t.colors.textAccent, marginBottom: Spacing.sm },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  cancel: { minHeight: TouchTarget, minWidth: TouchTarget, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  cancelText: { fontSize: Typography.base, fontWeight: '600', color: t.colors.accent },
  resultText: { fontSize: Typography.sm, color: t.colors.textMuted, marginTop: Spacing.sm + 2, paddingHorizontal: 4 },
  emptyActions: { alignItems: 'center', gap: Spacing.xs },
  headerActions: { flexDirection: 'row', gap: Spacing.sm },
}));
