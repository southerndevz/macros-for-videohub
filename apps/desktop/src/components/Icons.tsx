import React from 'react';

type IconProps = React.SVGProps<SVGSVGElement>;

const Svg: React.FC<IconProps> = ({ children, ...props }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...props}
  >
    {children}
  </svg>
);

export const SearchIcon = (p: IconProps) => (
  <Svg strokeWidth={2.2} {...p}>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="M15.5 15.5 20 20" />
  </Svg>
);

export const CloseIcon = (p: IconProps) => (
  <Svg strokeWidth={3} {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Svg>
);

export const GearIcon = (p: IconProps) => (
  <Svg strokeLinecap="butt" {...p}>
    <circle cx="12" cy="12" r="5.6" strokeWidth={4.4} />
    <circle cx="12" cy="12" r="8.9" strokeWidth={3} strokeDasharray="3.3 3.69" strokeDashoffset="1.65" />
  </Svg>
);

export const GridIcon = (p: IconProps) => (
  <Svg fill="currentColor" stroke="none" {...p}>
    <rect x="3" y="3" width="8" height="8" rx="1.6" />
    <rect x="13" y="3" width="8" height="8" rx="1.6" />
    <rect x="3" y="13" width="8" height="8" rx="1.6" />
    <rect x="13" y="13" width="8" height="8" rx="1.6" />
  </Svg>
);

export const ListIcon = (p: IconProps) => (
  <Svg strokeWidth={2.6} {...p}>
    <path d="M9 6h12M9 12h12M9 18h12" />
    <path d="M3.5 6h1M3.5 12h1M3.5 18h1" />
  </Svg>
);

export const MacroIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2.5" y="6" width="13" height="12" rx="3" />
    <path d="M10 12h11.5M18 8.5l3.5 3.5-3.5 3.5" />
  </Svg>
);

export const SelectHubIcon = (p: IconProps) => (
  <Svg strokeWidth={2} {...p}>
    <path d="M7 7 2.5 12 7 17M17 7l4.5 5-4.5 5" />
    <path d="M9 12h.01M12 12h.01M15 12h.01" strokeWidth={2.6} />
  </Svg>
);

export const StarIcon = (p: IconProps) => (
  <Svg fill="currentColor" stroke="none" {...p}>
    <path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5-5.9-3.1-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9L12 2.5Z" />
  </Svg>
);

export const ImportIcon = (p: IconProps) => (
  <Svg strokeWidth={2} {...p}>
    <path d="M12 3v11M7.5 10l4.5 4.5 4.5-4.5" />
    <path d="M4 14v4.5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V14" />
  </Svg>
);

export const ExportIcon = (p: IconProps) => (
  <Svg strokeWidth={2} {...p}>
    <path d="M12 15V4M7.5 8.5 12 4l4.5 4.5" />
    <path d="M4 14v4.5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V14" />
  </Svg>
);

export const PasteIcon = (p: IconProps) => (
  <Svg strokeWidth={2} {...p}>
    <rect x="5" y="4.5" width="14" height="16.5" rx="2" />
    <rect x="9" y="2.5" width="6" height="4" rx="1" fill="currentColor" />
    <path d="M9 11.5h6M9 15.5h6" />
  </Svg>
);

export const EditIcon = (p: IconProps) => (
  <Svg strokeWidth={2} {...p}>
    <path d="M19 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5" />
    <path d="M17.5 3.5 20.5 6.5 12 15l-3.5.5.5-3.5 8.5-8.5Z" />
  </Svg>
);

export const DiagnosticsIcon = (p: IconProps) => (
  <Svg strokeWidth={2} {...p}>
    <path d="M2.5 12h4l2.5-6 4.5 12 2.5-6h5.5" />
  </Svg>
);

export const NetworkIcon = (p: IconProps) => (
  <Svg strokeWidth={2} {...p}>
    <rect x="8.5" y="3" width="7" height="5" rx="1" />
    <rect x="2.5" y="16" width="7" height="5" rx="1" />
    <rect x="14.5" y="16" width="7" height="5" rx="1" />
    <path d="M12 8v4M6 16v-4h12v4" />
  </Svg>
);

export const ConnectIcon = (p: IconProps) => (
  <Svg strokeWidth={2} {...p}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
    <path d="M3.5 9h17M7.5 13h9M7.5 16h9" />
  </Svg>
);

export const TrashIcon = (p: IconProps) => (
  <Svg strokeWidth={2} {...p}>
    <path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" />
  </Svg>
);

export const PlusIcon = (p: IconProps) => (
  <Svg strokeWidth={1.2} {...p}>
    <path d="M12 3v18M3 12h18" />
  </Svg>
);

export const ChevronIcon = ({ dir, ...p }: IconProps & { dir: 'left' | 'right' }) => (
  <Svg strokeWidth={1.6} {...p}>
    <path d={dir === 'left' ? 'M15 4 7 12l8 8' : 'm9 4 8 8-8 8'} />
  </Svg>
);

export const KeyIcon = (p: IconProps) => (
  <Svg strokeWidth={2} {...p}>
    <circle cx="8" cy="15" r="4" />
    <path d="M10.8 12.2 20 3m-3 3 2.5 2.5M14.5 8.5l2 2" />
  </Svg>
);

export const SignOutIcon = (p: IconProps) => (
  <Svg strokeWidth={2} {...p}>
    <path d="M9 20H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h4" />
    <path d="M16 16l4-4-4-4M20 12H9" />
  </Svg>
);

export const AccountIcon = (p: IconProps) => (
  <Svg strokeWidth={1.6} {...p}>
    <circle cx="12" cy="12" r="9.5" />
    <circle cx="12" cy="10" r="3.2" />
    <path d="M6.2 18.6c1.3-2.3 3.4-3.6 5.8-3.6s4.5 1.3 5.8 3.6" />
  </Svg>
);
