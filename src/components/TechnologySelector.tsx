import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useTechnologies } from "@/hooks/useTechnologies";
import { Building2 } from "lucide-react";

interface TechnologySelectorProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
}

const TechnologySelector = ({ 
  value, 
  onChange, 
  className,
  placeholder = "Select Technology" 
}: TechnologySelectorProps) => {
  const { technologies, loading } = useTechnologies();

  if (loading) {
    return (
      <div className="h-10 bg-muted/50 rounded-md animate-pulse flex items-center px-3">
        <span className="text-sm text-muted-foreground">Loading technologies...</span>
      </div>
    );
  }

  // Resolve matching item regardless of whether value is code, name, name_bn, or Bengali legacy string
  const matchedTech = technologies.find(t => 
    t.code === value || 
    t.name === value || 
    t.name_bn === value ||
    (value?.includes('কম্পিউটার') && t.code === '85') ||
    (value?.includes('সিভিল') && t.code === '64') ||
    (value?.includes('ইলেকট্রিক্যাল') && t.code === '67') ||
    (value?.includes('মেকানিক্যাল') && t.code === '70') ||
    (value?.includes('অটোমোবাইল') && t.code === '62')
  );

  const activeValue = matchedTech ? (matchedTech.name_bn || matchedTech.name) : value;

  return (
    <Select 
      value={activeValue} 
      onValueChange={(val) => {
        onChange(val);
      }}
    >
      <SelectTrigger className={className}>
        <div className="flex items-center gap-2 truncate">
          <Building2 className="w-4 h-4 text-muted-foreground shrink-0" />
          <SelectValue placeholder={placeholder}>
            {matchedTech?.name || placeholder}
          </SelectValue>
        </div>
      </SelectTrigger>
      <SelectContent className="bg-popover border shadow-lg z-50 max-h-72">
        {technologies.map((tech) => {
          const itemVal = tech.name_bn || tech.name;
          return (
            <SelectItem key={tech.id || tech.code} value={itemVal}>
              <div className="flex items-center justify-between gap-4 py-0.5">
                <span className="font-medium text-sm">{tech.name}</span>
                <span className="text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-mono">{tech.code}</span>
              </div>
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
};

export default TechnologySelector;
