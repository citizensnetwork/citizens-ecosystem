/**
 * Every global the browser frontend uses, in one place, with its real type.
 *
 * The screens are separate scripts that share code through `window`. Each one is a typed module that exports what it puts on
 * `window`, and this file says which. So `window.Something` that no file provides, or a wrong name on something one does
 * provide, stops `pnpm typecheck`.
 *
 * Adding a global: export it from its file, set it on `window` there, and add its line here.
 * frontendGlobals.test.ts fails if this list and the files ever disagree.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { createWorld } from '@engine/config/world';

declare global {
  /** A callback whose arguments nobody has written down yet. Say what they are when you touch one. */
  type Fn = (...args: any[]) => any;

  interface Window {
    // about-sections.tsx
    AboutSections: typeof import('./app/about-sections').AboutSections;
    // admin.tsx
    AdminPage: typeof import('./app/admin').AdminPage;
    // app.tsx
    App: typeof import('./app/app').App;
    // apply.tsx
    ApplyPage: typeof import('./app/apply').ApplyPage;
    ApplyParts: typeof import('./app/apply').ApplyParts;
    OnboardingPage: typeof import('./app/apply').OnboardingPage;
    // apply-team.tsx
    ApplyTeam: typeof import('./app/apply-team').ApplyTeam;
    // auth.tsx
    AuthScreen: typeof import('./app/auth').AuthScreen;
    CrownMark: typeof import('./app/auth').CrownMark;
    LoadingSplash: typeof import('./app/auth').LoadingSplash;
    // automation.tsx
    AutomaticUpdatesCard: typeof import('./app/automation').AutomaticUpdatesCard;
    CC_AUTOMATION_HELPERS: typeof import('./app/automation').CC_AUTOMATION_HELPERS;
    SuggestionsTab: typeof import('./app/automation').SuggestionsTab;
    useAutomation: typeof import('./app/automation').useAutomation;
    // cohost-lib.tsx
    CCCohosts: typeof import('./app/cohost-lib').CCCohosts;
    // cohosts.tsx
    CohostInviteActions: typeof import('./app/cohosts').CohostInviteActions;
    CohostPanel: typeof import('./app/cohosts').CohostPanel;
    // connect-chrome.tsx
    ConnectChrome: typeof import('./app/connect-chrome').ConnectChrome;
    // connect-explore.tsx
    ConnectExplore: typeof import('./app/connect-explore').ConnectExplore;
    // connect-me.tsx
    ConnectMe: typeof import('./app/connect-me').ConnectMe;
    // connect-previews.tsx
    ConnectPreviews: typeof import('./app/connect-previews').ConnectPreviews;
    // connect-quiet.tsx
    ConnectQuiet: typeof import('./app/connect-quiet').ConnectQuiet;
    // connected-accounts.tsx
    ConnectedAccounts: typeof import('./app/connected-accounts').ConnectedAccounts;
    // contact-connect.tsx
    ContactConnect: typeof import('./app/contact-connect').ContactConnect;
    // contributor-profile.tsx
    ContributorProfile: typeof import('./app/contributor-profile').ContributorProfile;
    // convince.tsx
    ConsiderNote: typeof import('./app/convince').ConsiderNote;
    FriendsConsidering: typeof import('./app/convince').FriendsConsidering;
    // convince-lib.tsx
    CCConvince: typeof import('./app/convince-lib').CCConvince;
    // create.tsx
    CreateFlow: typeof import('./app/create').CreateFlow;
    WizardKit: typeof import('./app/create').WizardKit;
    // details.tsx
    DetailsList: typeof import('./app/details').DetailsList;
    // details-data.tsx, details-lines.tsx
    CCDetailsData: typeof import('./app/details-data').CCDetailsData;
    DetailsLines: typeof import('./app/details-lines').DetailsLines;
    // details-lib.tsx
    CCDetailsList: typeof import('./app/details-lib').CCDetailsList;
    // details-read-lib.tsx
    CCDetailsRead: typeof import('./app/details-read-lib').CCDetailsRead;
    // tool-frame.tsx, which-one.tsx, wheel.tsx
    ToolFrame: typeof import('./app/tool-frame').ToolFrame;
    WhichOne: typeof import('./app/which-one').WhichOne;
    CrownWheel: typeof import('./app/wheel').CrownWheel;
    // dashboard.tsx
    PortalTools: typeof import('./app/dashboard').PortalTools;
    // data.tsx
    DATA: typeof import('./app/data').DATA;
    // engagement.tsx
    CCEngagement: typeof import('./app/engagement').CCEngagement;
    // entity-card.tsx
    EntityCard: typeof import('./app/entity-card').EntityCard;
    EntityCardUtils: typeof import('./app/entity-card').EntityCardUtils;
    // event-extras.tsx
    EventExtras: typeof import('./app/event-extras').EventExtras;
    // event-updates.tsx
    EventUpdates: typeof import('./app/event-updates').EventUpdates;
    // explore-kingdom.tsx
    KingdomFind: typeof import('./app/explore-kingdom').KingdomFind;
    KingdomAsk: typeof import('./app/explore-kingdom').KingdomAsk;
    KingdomParts: typeof import('./app/explore-kingdom').KingdomParts;
    // map-search.tsx
    MapSearch: typeof import('./app/map-search').MapSearch;
    // explore-kit.tsx
    ExploreKit: typeof import('./app/explore-kit').ExploreKit;
    // explore-lib.tsx
    ExploreLib: typeof import('./app/explore-lib').ExploreLib;
    // explore-listing.tsx
    ExploreListing: typeof import('./app/explore-listing').ExploreListing;
    // explore-near.tsx
    ExploreNear: typeof import('./app/explore-near').ExploreNear;
    // explore-pin.tsx
    ExplorePin: typeof import('./app/explore-pin').ExplorePin;
    // explore-sheets.tsx
    ExploreSheets: typeof import('./app/explore-sheets').ExploreSheets;
    // home.tsx
    HomePage: typeof import('./app/home').HomePage;
    // icons.tsx
    Icon: typeof import('./app/icons').Icon;
    ccMissingIcon: typeof import('./app/icons').missingIcon;
    // insights.tsx
    AdminOverview: typeof import('./app/insights').AdminOverview;
    AdminReports: typeof import('./app/insights').AdminReports;
    // intake-upgrade.tsx
    IntakeUpgradePage: typeof import('./app/intake-upgrade').IntakeUpgradePage;
    // kept-lib.tsx
    useKept: typeof import('./app/kept-lib').useKept;
    // later.tsx
    CCLater: typeof import('./app/later').CCLater;
    // do-kit.tsx, do.tsx, projects.tsx
    DoKit: typeof import('./app/do-kit').DoKit;
    CrownBlock: typeof import('./app/crown-block').CrownBlock;
    DoPage: typeof import('./app/do').Page;
    CommunityPage: typeof import('./app/projects').Page;
    // lets-room.tsx
    LetsRooms: typeof import('./app/lets-room').LetsRooms;
    // lets.tsx
    LetsKindSheet: typeof import('./app/lets').KindSheet;
    LetsPage: typeof import('./app/lets').Page;
    // lets-lib.tsx
    LETS: typeof import('./app/lets-lib').LETS;
    // listing-actions.tsx
    ListingActions: typeof import('./app/listing-actions').ListingActions;
    // listing-claim.tsx
    CCListingClaim: typeof import('./app/listing-claim').CCListingClaim;
    // listing-details.tsx
    CCDetails: typeof import('./app/listing-details').CCDetails;
    // listing-lines.tsx
    ListingLines: typeof import('./app/listing-lines').ListingLines;
    // listing-pages.tsx
    ListingPages: typeof import('./app/listing-pages').ListingPages;
    // location-lib.tsx
    CCPhoto: typeof import('./app/photo-lib').CCPhoto;
    CCLocation: typeof import('./app/location-lib').CCLocation;
    // map.tsx
    LocationPicker: typeof import('./app/map').LocationPicker;
    MAP_ZOOM: typeof import('./app/map').MAP_ZOOM;
    MapTilerLogo: typeof import('./app/map').MapTilerLogo;
    StylizedMap: typeof import('./app/map').StylizedMap;
    // map-one-hand.tsx
    MapOneHand: typeof import('./app/map-one-hand').MapOneHand;
    // map-v2-card.tsx
    MapV2Card: typeof import('./app/map-v2-card').Card;
    // map-v2-explore.tsx
    MapV2Explore: typeof import('./app/map-v2-explore').MapV2Explore;
    // map-v2-gallery.tsx
    MapV2Gallery: typeof import('./app/map-v2-gallery').MapV2Gallery;
    // map-v2-lib.tsx
    MapV2: typeof import('./app/map-v2-lib').MapV2;
    // map-v2-nav.tsx
    MapV2Nav: typeof import('./app/map-v2-nav').Nav;
    MapV2NavLib: typeof import('./app/map-v2-nav').MapV2NavLib;
    // map-v2-nearby.tsx
    MapV2Nearby: typeof import('./app/map-v2-nearby').MapV2Nearby;
    // map-v2-news.tsx
    MapV2News: typeof import('./app/map-v2-news').MapV2News;
    // map-v2-online.tsx
    MapV2Online: typeof import('./app/map-v2-online').MapV2Online;
    // map-v2-pins.tsx
    MapV2Pins: typeof import('./app/map-v2-pins').MapV2Pins;
    // map-v2-qr.tsx
    MapV2QR: typeof import('./app/map-v2-qr').MapV2QR;
    // map-v2-row.tsx
    MapV2Row: typeof import('./app/map-v2-row').MapV2Row;
    // map-v2-sheet.tsx
    MapV2Sheet: typeof import('./app/map-v2-sheet').MapV2Sheet;
    // map-v2-strings.tsx
    MapV2Strings: typeof import('./app/map-v2-strings').MapV2Strings;
    // map-v2-switch.tsx
    MapV2Switch: typeof import('./app/map-v2-switch').MapV2Switch;
    // map-v2-time.tsx
    MapV2Time: typeof import('./app/map-v2-time').MapV2Time;
    // quiet-corner.tsx
    QuietCorner: typeof import('./app/quiet-corner').QuietCorner;
    // me-identity.tsx
    MeIdentity: typeof import('./app/me-identity').MeIdentity;
    // me-person.tsx
    MePerson: typeof import('./app/me-person').MePerson;
    // me-settings.tsx
    MeSettings: typeof import('./app/me-settings').MeSettings;
    MePhoto: typeof import('./app/me-photo').MePhoto;
    // social-posts.tsx, social-view.tsx
    SocialPosts: typeof import('./app/social-posts').SocialPosts;
    SocialView: typeof import('./app/social-view').SocialView;
    // series-lib.tsx, series-cards.tsx, series-sound.tsx, series-pages.tsx, series-edit.tsx
    CCSeries: typeof import('./app/series-lib').CCSeries;
    SeriesCard: typeof import('./app/series-cards').SeriesCard;
    SeriesCover: typeof import('./app/series-cards').SeriesCover;
    SeriesShelf: typeof import('./app/series-cards').SeriesShelf;
    SeriesLearn: typeof import('./app/series-cards').SeriesLearn;
    SeriesGoing: typeof import('./app/series-cards').SeriesGoing;
    SeriesSound: typeof import('./app/series-sound').SeriesSound;
    SeriesBar: typeof import('./app/series-sound').SeriesBar;
    SeriesPage: typeof import('./app/series-pages').SeriesPage;
    SeriesEdit: typeof import('./app/series-edit').SeriesEdit;
    // moment-view.tsx
    MomentView: typeof import('./app/moment-view').MomentView;
    MeEdit: typeof import('./app/me-edit').MeEdit;
    MePlace: typeof import('./app/me-edit').MePlace;
    MeUsername: typeof import('./app/me-edit').MeUsername;
    MeAbout: typeof import('./app/me-edit').MeAbout;
    // messages.tsx
    CCMessages: typeof import('./app/messages').CCMessages;
    MessagesPage: typeof import('./app/messages').MessagesPage;
    // messages-panel.tsx
    MessagesPanelHost: typeof import('./app/messages-panel').MessagesPanelHost;
    // moments.tsx
    MomentsBox: typeof import('./app/moments').MomentsBox;
    // moments-lib.tsx
    CCMoments: typeof import('./app/moments-lib').CCMoments;
    // onboarding-presets-lib.tsx
    CCPresets: typeof import('./app/onboarding-presets-lib').CCPresets;
    // page-hero.tsx
    PageHero: typeof import('./app/page-hero').PageHero;
    // pages.tsx
    NotificationsPage: typeof import('./app/pages').NotificationsPage;
    // pending-application.tsx
    PendingApplicationPage: typeof import('./app/pending-application').PendingApplicationPage;
    // people-attending.tsx
    CCPeopleAttending: typeof import('./app/people-attending').CCPeopleAttending;
    PeopleAttending: typeof import('./app/people-attending').PeopleAttending;
    // place-posts.tsx
    CCPlacePosts: typeof import('./app/place-posts').CCPlacePosts;
    // pop-ups.tsx
    PopUps: typeof import('./app/pop-ups').PopUps;
    // pop-ups-lib.tsx
    CCPopUps: typeof import('./app/pop-ups-lib').CCPopUps;
    // portal.tsx
    DashboardPage: typeof import('./app/portal').PortalPage;
    // portal-kit.tsx
    PortalKit: typeof import('./app/portal-kit').PortalKit;
    // portal-items.tsx
    PortalItems: typeof import('./app/portal-items').PortalItems;
    // portal-lib.tsx
    CCPortal: typeof import('./app/portal-lib').CCPortal;
    CCLook: typeof import('./app/look').CCLook;
    // posts-composer.tsx
    PostsComposer: typeof import('./app/posts-composer').PostsComposer;
    // profiles.tsx
    CitizenProfilePage: typeof import('./app/profiles').CitizenProfilePage;
    ContributorProfilePage: typeof import('./app/profiles').ContributorProfilePage;
    ProfileParts: typeof import('./app/profiles').ProfileParts;
    // pull-up.tsx
    ListingPullUp: typeof import('./app/pull-up').ListingPullUp;
    // report.tsx
    CCReport: typeof import('./app/report').CCReport;
    // routes.tsx
    CC_ROUTES: typeof import('./app/routes').CC_ROUTES;
    // saved-lib.tsx
    CCSaved: typeof import('./app/saved-lib').CCSaved;
    // services.tsx
    CCServices: typeof import('./app/services').CCServices;
    // services-lib.tsx
    CCServicesLib: typeof import('./app/services-lib').CCServicesLib;
    // serving-areas.tsx
    ServingAreas: typeof import('./app/serving-areas').ServingAreas;
    // serving-areas-lib.tsx
    CCServing: typeof import('./app/serving-areas-lib').CCServing;
    // shell.tsx
    AccountButton: typeof import('./app/shell').AccountButton;
    ProfilePanel: typeof import('./app/shell').ProfilePanel;
    Shell: typeof import('./app/shell').Shell;
    // store.tsx
    AppContext: typeof import('./app/store').AppCtx;
    AppProvider: typeof import('./app/store').AppProvider;
    authedFetch: typeof import('./app/store').authedFetch;
    geocodeAddress: typeof import('./app/store').geocodeAddress;
    reverseGeocode: typeof import('./app/store').reverseGeocode;
    uploadImage: typeof import('./app/store').uploadImage;
    useApp: typeof import('./app/store').useApp;
    useBackGuard: typeof import('./app/store').useBackGuard;
    useDialog: typeof import('./app/dialog').useDialog;
    viewCentre: typeof import('./app/store').viewCentre;
    // studio.tsx
    Studio: typeof import('./app/studio').StudioApi;
    // tags-lib.tsx
    CCTags: typeof import('./app/tags-lib').CCTags;
    // tags.tsx
    TagPick: typeof import('./app/tags').TagPick;
    // wizard-lib.tsx
    CCWizard: typeof import('./app/wizard-lib').CCWizard;
    // explore-moments.tsx
    ExploreMoments: typeof import('./app/explore-moments').ExploreMoments;
    // desk-lib.tsx, listings-desk.tsx
    DeskLib: typeof import('./app/desk-lib').DeskLib;
    ListingsDesk: typeof import('./app/listings-desk').ListingsDesk;
    // studio-lib.tsx
    CCStudio: typeof import('./app/studio-lib').CCStudio;
    // page-look-lib.tsx, page-look.tsx
    PageLookLib: typeof import('./app/page-look-lib').PageLookLib;
    PageLook: typeof import('./app/page-look').PageLook;
    // arrange.tsx, map-bubble.tsx
    Arrange: typeof import('./app/arrange').Arrange;
    MapBubble: typeof import('./app/map-bubble').MapBubble;
    // taps.tsx
    CCTaps: typeof import('./app/taps').CCTaps;
    // ui.tsx
    UI: typeof import('./app/ui').UI;

    // set while the app runs
    /** What the store lets a browser test drive. */
    __cc: any;
    /** The live map, for the browser tests. */
    __ccMap: any;
    __ccMissingIcons: string[];
    /** A browser test brings the card arrows back with this (connect-explore.tsx). */
    CC_EDGE_ARROWS?: boolean;

    // the scripts that load before the screens
    WORLD: ReturnType<typeof createWorld>;
    /** The Citizens apps, and which one this is (engine-world.js). */
    CITIZENS: { readonly here: string; readonly copyright: string; readonly apps: readonly { readonly slug: string; readonly href: string; readonly soon: boolean }[] };
    CC_AUTH: any;
    CC_AUTH_HELPERS: any;
    CC_SUPABASE: SupabaseClient<any, any, any>;
    __CC_ENV: Record<string, string>;
    maplibregl: any;
    ccLoadMaplibre: () => Promise<any>;
    lucide: { icons: Record<string, any> };
    supabase: any;

    // the phone app only (capacitor-bridge.js)
    Capacitor?: any;
    CapCore?: any;
    CapApp?: any;
    CapBrowser?: any;
    CapGeolocation?: any;
    CapPush?: any;
  }
}
