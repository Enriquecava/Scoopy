class AddNormalizationToUnitMeasures < ActiveRecord::Migration[8.1]
  def change
    add_column :unit_measures, :normalization_dimension, :string
    add_column :unit_measures, :normalization_factor, :decimal, precision: 20, scale: 12
    add_column :unit_measures, :normalized_unit, :string
  end
end
