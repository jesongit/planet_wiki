// 独立轻量入口：只负责筛选栏初始化，先于 wiki-client 主 bundle 执行，
// 避免大型图鉴页（如家具）上筛选栏随重脚本一起延迟出现。
import { all } from "./journal";
import { filters } from "./filters";

all("[data-filters]").forEach(filters);
