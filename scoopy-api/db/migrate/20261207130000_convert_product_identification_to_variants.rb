class ConvertProductIdentificationToVariants < ActiveRecord::Migration[8.1]
  def up
    rename_column :product_identifications, :identifier, :identifiers
    change_column :product_identifications,
                  :identifiers,
                  :jsonb,
                  using: <<~SQL.squish
                    CASE
                      WHEN identifiers IS NULL THEN NULL
                      ELSE jsonb_build_array(jsonb_build_object('variante', NULL, 'sku', identifiers))
                    END
                  SQL
  end

  def down
    change_column :product_identifications,
                  :identifiers,
                  :string,
                  using: "identifiers -> 0 ->> 'sku'"
    rename_column :product_identifications, :identifiers, :identifier
  end
end
