import { LucideIcon } from "lucide-react";

interface RoleCardProps {
  title: string;
  titleBn: string;
  description: string;
  icon: LucideIcon;
  onClick: () => void;
}

const RoleCard = ({ title, titleBn, description, icon: Icon, onClick }: RoleCardProps) => {
  return (
    <button
      onClick={onClick}
      className="glass-card p-4 sm:p-6 md:p-8 text-left w-full hover:shadow-elevated transition-all duration-300 hover:-translate-y-1 md:hover:-translate-y-2 group relative overflow-hidden h-full"
    >
      <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-secondary/5 opacity-0 group-hover:opacity-100 transition-opacity" />
      
      <div className="relative z-10 flex flex-row sm:flex-col items-start gap-3 sm:gap-0">
        <div className="w-12 h-12 sm:w-14 sm:h-14 md:w-16 md:h-16 rounded-xl sm:rounded-2xl gradient-primary flex items-center justify-center sm:mb-4 md:mb-6 group-hover:scale-105 md:group-hover:scale-110 transition-transform shadow-lg flex-shrink-0">
          <Icon className="w-6 h-6 sm:w-7 sm:h-7 md:w-8 md:h-8 text-primary-foreground" />
        </div>
        
        <div className="flex-1 min-w-0">
          <h3 className="text-lg sm:text-xl md:text-2xl font-bold text-foreground mb-0.5 sm:mb-1">{titleBn}</h3>
          <p className="text-xs sm:text-sm text-muted-foreground mb-1.5 sm:mb-3">{title}</p>
          <p className="text-sm sm:text-base text-muted-foreground line-clamp-2 sm:line-clamp-none">{description}</p>
        </div>
      </div>
      
      <div className="mt-3 sm:mt-4 md:mt-6 flex items-center text-primary font-medium group-hover:text-secondary transition-colors text-sm sm:text-base">
        <span>Enter Portal</span>
        <svg className="w-4 h-4 sm:w-5 sm:h-5 ml-2 group-hover:translate-x-1 sm:group-hover:translate-x-2 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
        </svg>
      </div>
    </button>
  );
};

export default RoleCard;
